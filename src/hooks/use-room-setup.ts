import { useCallback, useEffect, useRef, useState } from 'react'
import type { RoomState } from '@/lib/room-presence'
import {
  DEFAULT_SHARED_ROOM_SETUP,
  isRoomSetupRecord,
  readRoomSetup,
  restoreRoomSetup,
  saveRoomSetup,
  type RoomSetup,
  type RoomSetupRecord,
  type RoomSetupStage,
  type RoomSetupUrlStep,
  type SharedRoomSetup,
} from '@/lib/room-setup'

const SAVE_DELAY_MS = 250
const POLL_INTERVAL_MS = 10_000
const REQUEST_TIMEOUT_MS = 8_000
const UNAVAILABLE_NOTICE = 'Couldn’t sync setup. Your partner may see different picks.'

type LocalSetupChanges = Partial<Omit<RoomSetup, keyof SharedRoomSetup>>

function partnerPick(previous: SharedRoomSetup, next: SharedRoomSetup) {
  const picks: string[] = []
  const title = (id: string) => id[0].toUpperCase() + id.slice(1)
  if (previous.boothId !== next.boothId) picks.push(`${title(next.boothId)} booth`)
  if (previous.sizeId !== next.sizeId) picks.push(next.sizeId === '4cut' ? '4 cut' : 'Polaroid')
  if (previous.frameId !== next.frameId) picks.push(`${title(next.frameId)} frame`)
  return picks.length ? `Your partner picked ${picks.join(', ')}.` : ''
}

export function useRoomSetup({ code, enabled, initialStep, initialState, onAccessLost }: {
  code: string
  enabled: boolean
  initialStep: RoomSetupUrlStep | null
  initialState: RoomState
  onAccessLost: () => void
}) {
  const [view, setView] = useState<{ setup: RoomSetup; notice: string; advancing: boolean } | null>(null)
  const actions = useRef<{
    update: (changes: LocalSetupChanges) => void
    advance: (stage: RoomSetupStage) => void
    pick: (changes: Partial<SharedRoomSetup>) => void
  } | null>(null)
  const updateSetup = useCallback((changes: LocalSetupChanges) => actions.current?.update(changes), [])
  const advanceSetup = useCallback((stage: RoomSetupStage) => actions.current?.advance(stage), [])
  const pickSetup = useCallback((changes: Partial<SharedRoomSetup>) => actions.current?.pick(changes), [])

  useEffect(() => {
    if (!enabled) return

    const endpoint = `/api/rooms/${encodeURIComponent(code)}/setup`
    const stored = readRoomSetup(code)
    let current = restoreRoomSetup(stored, initialStep, initialState)
    // A direct Shoot URL selects a view without changing the saved setup step.
    let savedStage = initialStep === 'shoot' ? restoreRoomSetup(stored, null, initialState).stage : current.stage
    let confirmed: RoomSetupRecord | null = null
    let queued: Partial<SharedRoomSetup> | null = null
    let saving = false
    let nextStage: RoomSetupStage | null = null
    let saveTimer: number | null = null
    let request: AbortController | null = null
    let unavailable = false
    let partnerNotice = ''
    let syncing = false
    let closed = false

    const serverChoices = () => confirmed?.setup ?? DEFAULT_SHARED_ROOM_SETUP

    function cache() {
      // The gallery still reads this snapshot for a draft without saved setup IDs.
      const snapshot = { ...current, ...(confirmed && serverChoices()), stage: savedStage, savedAt: Date.now() }
      saveRoomSetup(code, snapshot)
    }

    function publish() {
      cache()
      setView({ setup: current, notice: unavailable ? UNAVAILABLE_NOTICE : partnerNotice, advancing: nextStage !== null })
    }

    function stop() {
      closed = true
      if (saveTimer !== null) window.clearTimeout(saveTimer)
      request?.abort()
    }

    async function requestSetup(selection?: SharedRoomSetup) {
      const controller = new AbortController()
      const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
      request = controller
      try {
        const response = await fetch(endpoint, {
          cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: controller.signal,
          ...(selection && { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(selection) }),
        })
        if (closed) return null
        if (response.status === 401) {
          stop()
          onAccessLost()
          return null
        }
        if (!response.ok) return null
        const record: unknown = await response.json()
        return !controller.signal.aborted && isRoomSetupRecord(record) ? record : null
      } catch {
        return null
      } finally {
        request = null
        window.clearTimeout(timeout)
      }
    }

    function confirm(record: RoomSetupRecord) {
      // Requests are serialized; two different commits can fall in the same millisecond.
      if (confirmed?.updatedAt && (!record.updatedAt || Date.parse(record.updatedAt) < Date.parse(confirmed.updatedAt))) return
      confirmed = record
    }

    async function sync() {
      if (closed || syncing || saveTimer !== null) return
      const edits = queued
      syncing = true
      saving = edits !== null
      try {
        // Rebase only deliberate picks on a fresh server read. A stale tab or
        // pre-013 fallback must never seed the rest of a write with cached IDs.
        let record = await requestSetup()
        if (closed) return
        const canAnnounce = confirmed !== null && !unavailable
        if (record) confirm(record)

        if (queued !== edits) return
        if (edits) {
          queued = null
          if (record) {
            record = await requestSetup({ ...serverChoices(), ...edits })
            if (closed) return
            if (record) confirm(record)
          }
        }
        if (queued) {
          cache()
          return
        }

        if (record) {
          const shared = serverChoices()
          if (canAnnounce) partnerNotice = partnerPick(current, shared) || partnerNotice
          current = { ...current, ...shared }
        } else {
          partnerNotice = ''
        }
        unavailable = record === null
        if (nextStage) {
          current = { ...current, stage: nextStage }
          savedStage = nextStage
          nextStage = null
        }
        publish()
      } finally {
        saving = false
        syncing = false
        if (queued) void sync()
      }
    }

    actions.current = {
      update(changes) {
        if (closed) return
        if (changes.stage) nextStage = null
        const leavingFrame = current.stage === 'frame' && changes.stage === 'ready'
        current = { ...current, ...changes }
        if (changes.stage) savedStage = changes.stage
        publish()
        if (leavingFrame) void sync()
      },
      advance(stage) {
        if (closed) return
        if (!queued && !saving) return actions.current?.update({ stage })

        // A reload on the next screen must see the submitted pick. Finish the
        // normal read/rebase/write first, including any save already in flight.
        nextStage = stage
        if (saveTimer !== null) window.clearTimeout(saveTimer)
        saveTimer = null
        publish()
        void sync()
      },
      pick(changes) {
        if (closed) return
        queued = { ...queued, ...changes }
        current = { ...current, ...changes }
        partnerNotice = ''
        if (saveTimer !== null) window.clearTimeout(saveTimer)
        saveTimer = window.setTimeout(() => {
          saveTimer = null
          void sync()
        }, SAVE_DELAY_MS)
        publish()
      },
    }

    function refresh() {
      // A partner can still be picking a frame while this tab is on Ready.
      if (current.stage !== 'camera') void sync()
    }

    const poll = window.setInterval(refresh, POLL_INTERVAL_MS)
    window.addEventListener('focus', refresh)
    void sync()
    return () => {
      stop()
      actions.current = null
      window.clearInterval(poll)
      window.removeEventListener('focus', refresh)
    }
  }, [code, enabled, initialState, initialStep, onAccessLost])

  return { setup: view?.setup ?? null, notice: view?.notice ?? '', advancing: view?.advancing ?? false, updateSetup, advanceSetup, pickSetup }
}
