# Photobooth visual design system

**Status:** authoritative visual direction · supersedes the previous dark theme.
**Reference:** the eleven supplied screenshots (getangie-style light photobooth wizard).
**Product identity:** a playful, premium, physical-photo-strip experience. Light, soft, pink, tactile. Not a SaaS dashboard.

This file answers "how should it look and feel". [UI_CLONE_SPEC.md](UI_CLONE_SPEC.md) answers "which screen contains what".

---

## 1. Non-negotiables

1. **Light, not dark.** The app lives on a near-white canvas. Photos and the strip provide the colour.
2. **Pink is the action colour.** A single pink gradient owns primary CTAs, active steps, selection rings and the brand mark.
3. **Big, confident type.** Screen titles are 40–56px, weight 800, tight tracking. Body copy is quiet and grey.
4. **Pill-first controls.** Primary buttons, back buttons, tabs, filters and category chips are fully rounded. Cards use 16–24px radius, never 4px.
5. **One decision per screen.** Each wizard screen has one headline, one short subtitle, one choice surface and one bottom CTA.
6. **The strip is always visible when it matters.** From Pick onward, the live strip preview sits beside (desktop) or above/below (mobile) the controls.
7. **Soft depth only.** White surfaces, 1px warm-grey borders, low-spread shadows. No glassmorphism, no neon, no heavy gradients except the CTA and the home hero.
8. **Playful, not childish.** Rounded and warm, but the typography and spacing stay premium. No clip-art UI chrome, no emoji as icons outside the sticker picker.

---

## 2. Colour tokens

Add these to `src/app/globals.css` and expose them through Tailwind's `@theme inline`.

```css
:root {
  /* Canvas */
  --bg: #f6f6f8;
  --bg-soft: #fbfbfc;
  --surface: #ffffff;
  --surface-muted: #f1f1f4;
  --surface-pink: #fff0f6;

  /* Ink */
  --ink: #17171c;
  --ink-2: #62626e;
  --ink-3: #9797a3;
  --ink-inverse: #ffffff;

  /* Lines */
  --line: #e8e8ee;
  --line-strong: #d8d8e2;

  /* Brand */
  --pink-50: #fff0f6;
  --pink-100: #ffe1ec;
  --pink-200: #ffc7dc;
  --pink-300: #f9a3c4;
  --pink-400: #f57aa9;
  --pink-500: #ef4f8c;
  --pink-600: #e33c7d;
  --pink-700: #c92c69;

  /* Accents (secondary only) */
  --violet: #8b7cf6;
  --violet-soft: #eeeafe;
  --blue: #5b9cf8;
  --blue-soft: #eaf2ff;
  --mint: #8ed9bd;
  --mint-soft: #e8f8f1;
  --cream: #f2e3c6;
  --slate: #6b7280;

  /* Semantic */
  --success: #1fa971;
  --warning: #e59a12;
  --error: #e5484d;
  --info: #3f7fe8;

  /* Gradients */
  --gradient-cta: linear-gradient(100deg, #bd2a68 0%, #c63b73 55%, #c24577 100%);
  --gradient-hero: linear-gradient(135deg, #f36a9f 0%, #d96bc4 45%, #8a7cf0 100%);

  /* Radius */
  --radius-pill: 999px;
  --radius-xs: 8px;
  --radius-sm: 12px;
  --radius-md: 16px;
  --radius-lg: 22px;
  --radius-xl: 30px;

  /* Shadow */
  --shadow-xs: 0 1px 2px rgb(20 20 30 / 0.04);
  --shadow-sm: 0 2px 8px rgb(20 20 30 / 0.05), 0 1px 2px rgb(20 20 30 / 0.04);
  --shadow-md: 0 10px 30px rgb(20 20 30 / 0.08);
  --shadow-lg: 0 28px 70px rgb(20 20 30 / 0.14);
  --shadow-pink: 0 10px 30px rgb(239 79 140 / 0.28);
}
```

### Usage rules

| Token | Use |
| --- | --- |
| `--bg` | Every wizard page background |
| `--surface` | Cards, option tiles, dialogs, camera panels |
| `--surface-pink` | Selected option background, soft callouts |
| `--pink-500` / `--gradient-cta` | Primary CTA, active step, selected ring, brand accents |
| `--violet` / `--blue` | Secondary highlights, gradient tails, "new" badges |
| `--ink` | Headlines and primary labels |
| `--ink-2` | Subtitles and helper copy |
| `--ink-3` | Placeholders, disabled labels, timestamps |
| `--line` | 1px card and input borders |
| `--error` | Destructive actions and inline errors only |

**Do not** use pink as a large page background except the home hero. **Do not** mix more than one accent gradient on a screen.

---

## 3. Typography

### Font

Use **Nunito Sans** (Google Fonts, `next/font/google`) for both display and body. It matches the reference's warm, heavy, rounded-but-clean headings.

```ts
import { Nunito_Sans } from 'next/font/google'

export const nunito = Nunito_Sans({
  subsets: ['latin'],
  weight: ['400', '600', '700', '800', '900'],
  variable: '--font-nunito',
})
```

Fallback: `system-ui, -apple-system, "Segoe UI", sans-serif`.
No second display face. No monospace except the room-code tiles.

### Scale

| Role | Size / line | Weight | Tracking |
| --- | --- | --- | --- |
| Display (home) | `clamp(44px, 7vw, 76px)` / 1.02 | 900 | -0.03em |
| Page title | `clamp(34px, 4.6vw, 52px)` / 1.08 | 800 | -0.025em |
| Section title | 24–28px / 1.2 | 800 | -0.02em |
| Card title | 18px / 1.3 | 700 | -0.01em |
| Body | 16px / 1.55 | 400 | 0 |
| Body small | 14px / 1.5 | 400 | 0 |
| Caption / label | 12px / 1.3 | 700 | 0.02em |
| Button | 16–17px / 1 | 800 | 0 |

Rules:
- Titles are **sentence case**, never all-caps. ("Pick a frame", not "PICK A FRAME".)
- Subtitles are `--ink-2`, max ~52ch, centred under the title.
- Labels under option cards are 13–14px, weight 600, `--ink`.
- Helper text is 13px, `--ink-3`.
- No italic. No letter-spaced body copy.

---

## 4. Spacing, radius, depth

- Base unit: **4px**.
- Page gutter: 20px mobile, 32px tablet, 48px desktop.
- Content max-width: **1180px**; control column max-width **560px**.
- Title → subtitle: 10px. Subtitle → choice surface: 28px. Choice surface → CTA: 32px.
- Option grid gap: 12px mobile, 16px desktop.
- Card padding: 16px mobile, 20–24px desktop.
- Section gap: 40–56px.

Radius:
- Pills and CTAs: `--radius-pill`.
- Option cards / panels: `--radius-md` (16px) or `--radius-lg` (22px).
- Dialogs: `--radius-xl` (30px).
- Photo inside a strip: 2–4px (physical print feel).
- Never use 4px on a container, never 40px on a small chip.

Depth:
- Default card: `--shadow-sm` + 1px `--line`.
- Selected card: 2px `--pink-500` ring + `--surface-pink` background + `--shadow-sm`.
- Floating pills (Back, timer): `--shadow-sm`.
- Dialog: `--shadow-lg`.
- Primary CTA: `--shadow-pink` at rest; lift 2px on hover.

---

## 5. Page architecture

Every wizard screen uses the same shell:

```
┌──────────────────────────────────────────────────────────┐
│ [‹ Back]              ●—●—●—●—●              [⏱ 4:18]   │  top bar (72px)
│                     Frame Shoot Pick Style Done          │
│                                                          │
│                    Pick a frame                          │  title block
│             Your photos go in the white boxes.           │
│                                                          │
│   ┌──────────────────────────────────────────────────┐   │
│   │                 choice surface                   │   │
│   └──────────────────────────────────────────────────┘   │
│                                                          │
│                    [      Next      ]                    │  sticky bottom CTA
└──────────────────────────────────────────────────────────┘
```

### Top bar
- Left: **Back** pill — white, 1px `--line`, `--shadow-sm`, 44px height, pink chevron, label `Back`. Always navigates one step, never loses captured photos without confirmation.
- Centre: **StepRail** (five steps: Frame, Shoot, Pick, Style, Done).
- Right: **Timer** pill — white, clock icon, `mm:ss`, tabular numerals. Shown from Frame through Done when a room deadline exists.
- Mobile: Back pill and timer share the first row; rail sits below with smaller labels.

### StepRail
- 5 nodes on a dotted connector line.
- Completed: pink fill + white check.
- Active: pink fill + 4px white ring + pink outer ring; label `--ink` weight 800.
- Upcoming: white fill + `--line-strong` border; label `--ink-3`.
- Connector: 2px dotted `--line-strong`; completed segment pink.
- Clicking a completed step is allowed. Clicking an upcoming step is disabled.

### Bottom CTA
- Full width of the control column, max 520px, 56px height, pill.
- Primary: `--gradient-cta`, white 800 text, `--shadow-pink`.
- Disabled: `--surface-muted`, `--ink-3`, no shadow, `cursor: not-allowed`.
- On mobile it sticks above the safe area with a white-to-transparent fade behind it.
- Secondary CTA: white pill, 1px `--line`, `--ink`, 800 text.

---

## 6. Core components

### 6.1 Buttons

**PrimaryCta**
```
height: 56px; radius: pill; background: var(--gradient-cta); color: white;
font: 800 17px; box-shadow: var(--shadow-pink);
hover: translateY(-1px) brightness(1.02); active: scale(.985);
focus-visible: 3px white ring + 2px pink offset;
```

**SecondaryButton**
```
height: 52px; radius: pill; background: white; border: 1px solid var(--line);
color: var(--ink); font: 800 16px;
hover: border-color: var(--pink-300); background: var(--pink-50);
```

**BackPill** — 44px, white, `--shadow-sm`, 1px `--line`, pink chevron + `Back` 800 14px.

**IconButton** — 44×44 circle, white, 1px `--line`; hover `--surface-muted`.

**TabPill** — inside a `--surface-muted` track with 4px padding. Active tab: white pill + `--shadow-xs` + `--ink` 800. Inactive: transparent + `--ink-2` 600. Used for Background/Face filter and Stickers/Draw/Text.

### 6.2 Option card

Used for booths, sizes, frames, filters, backgrounds.

```
background: white; border: 1px solid var(--line); border-radius: var(--radius-md);
padding: 10px; transition: 180ms ease;
hover: border-color: var(--line-strong); transform: translateY(-2px); box-shadow: var(--shadow-sm);
selected: border: 2px solid var(--pink-500); background: var(--pink-50); box-shadow: var(--shadow-sm);
label: centred below preview, 13px 700;
```

Selected state must never rely on colour alone: add a small pink check badge in the top-right.

### 6.3 Frame preview

A miniature vertical strip, not a photo. 4 stacked 4:3 rectangles with a 6–10px frame border and a 28px footer. Render it with CSS, no image asset. Frame colours: Black `#17171c`, White `#ffffff`, Cream `#f2e3c6`, Pink `#f7a8c4`, Blue `#9cc4f5`, Mint `#a9e2c8`, Slate `#6b7280`. Selected frame gets a 2px pink ring around the card, not around the strip.

### 6.4 Photo strip preview

The hero object. Always a real vertical strip:

```
width: 220–300px (desktop), 160–220px (mobile)
background: selected frame colour
padding: 10–14px
photos: 4 × aspect-ratio 4/3, object-fit: cover, 2px gap
footer: 28–36px, centred date + optional caption, 11–12px 700
shadow: var(--shadow-md)
transform: rotate(-1.5deg) on home hero only; straight in the wizard
```

- Never stretch a portrait into 4:3. Crop with `object-fit: cover`.
- Loading: each slot shows a soft `--surface-muted` block with a tiny spinner, not a grey void.
- Empty: dashed 1px `--line-strong` slot with a plus icon.
- On mobile, the preview may collapse to a sticky mini-strip (72px wide) at the top of the controls.

### 6.5 Choice grids

- **Booth grid:** 6 cards, 3 columns desktop / 2 tablet / 1.5 mobile (horizontal scroll-snap on mobile).
- **Size grid:** 4 cards, 2×2 mobile / 4 across desktop.
- **Frame colours:** 7 cards, 4 across mobile / 7 across desktop.
- **Filter grid:** 3 columns desktop / 2 mobile; each card shows a cropped sample of the first selected photo with the filter applied, plus the name.
- **Background grid:** circular 64–72px thumbnails, 5–6 per row, grouped by category label.
- **Sticker grid:** five 56px tiles in a wrapping grid. The placed list shows the count and remove controls.

### 6.6 Dialogs

- Overlay: `rgb(20 20 30 / 0.45)`, `backdrop-filter: blur(6px)`.
- Panel: white, `--radius-xl`, `--shadow-lg`, max-width 520px, padding 28px.
- Title 28px/800; subtitle 15px `--ink-2`; close button top-right 36px circle.
- Mobile: bottom sheet, top radius 28px, drag handle, max-height 88dvh, scroll inside.
- Always close on Escape and backdrop click unless the action is destructive.

### 6.7 Room code

- Five tiles, 56×64px, `--ink` background, white 30px 900 character, radius 12px, 8px gap.
- Copy link + Share buttons below: white pills with pink text and 1px pink-200 border.
- Waiting line: small pink spinner + `Waiting for your partner…` in `--ink-2`.
- Manual fallback: the code is selectable text and a `Copy code` button; never rely on clipboard only.

### 6.8 Toasts / inline feedback

- Toast: white, `--shadow-md`, 1px `--line`, left 3px semantic bar, 14px text, bottom-centre mobile / top-right desktop.
- Inline error: 13px `--error`, 6px above the control, icon optional.
- Save state: `Saving…` / `Saved` / `Not saved` in 12px `--ink-3`, never a modal.

---

## 7. Screen blueprints

Detailed content, copy and states live in [UI_CLONE_SPEC.md](UI_CLONE_SPEC.md). Visual summary:

| Step | Screen | Visual centrepiece |
| --- | --- | --- |
| 0 | Home | Pink→violet gradient, white hero card, hanging strip mock |
| 1 | Pick a booth | 6 wide cards with mini strip art + pink arrow |
| 2 | Invite | 5 code tiles + copy/share + waiting |
| 3 | Pick a size | 4 large cards with outline strip diagrams |
| 4 | Pick a frame | Category chips + 7 colour strip cards |
| 5 | Get ready | Split camera preview + background/filter grid + toolbar |
| 6 | Shoot | Full camera stage, big countdown, 6 progress dots |
| 7 | Pick your 4 | 12 photos with numbered selection badges + live strip |
| 8 | Pick a filter | 8 filtered samples + live strip |
| 9 | Decorate | Stickers / Draw / Text tabs + sticker grid |
| 10 | Done | Final strip + Save/Share; disabled Copy link and informational Print/HD cards |

---

## 8. Motion

- Durations: 150ms hover, 220ms selection, 320ms step transition, 600ms capture flash.
- Easing: `cubic-bezier(.22,1,.36,1)` for entrances; `ease-out` for exits.
- Step transition: current content fades/translates 12px up, next content fades/translates in from 12px below. 260ms.
- Option selection: border/background 180ms; preview cross-fade 220ms.
- Strip build: photos drop in one by one, 70ms stagger, 260ms each.
- Countdown: number scales 1.15 → 1 with a 120ms pop each second.
- Respect `prefers-reduced-motion`: remove transforms, keep opacity fades under 100ms.
- No parallax, no autoplay carousels, no bouncing UI chrome.

---

## 9. Responsive rules

| Breakpoint | Layout |
| --- | --- |
| `< 640px` | Single column; rail compact; controls below preview; CTA sticky; dialogs become sheets |
| `640–1024px` | Two columns for preview + controls where useful; grids 2–3 columns |
| `> 1024px` | Max 1180px container; 2-column editor (preview left, controls right); 4–7 column grids |
| `> 1440px` | Same max width; increase outer breathing room only |

- No horizontal page scroll. Deliberate carousels only (booth cards on mobile, sticker categories).
- Done stacks below 768px. At 768px and above, the strip sits left of the action panel, which is capped at 520px at every width.
- Touch targets ≥ 44px. Space between tap targets ≥ 8px.
- Safe-area padding for sticky CTAs: `padding-bottom: max(16px, env(safe-area-inset-bottom))`.
- Camera stage: 4:3 on desktop, full-width portrait-friendly on mobile; never crop the participant labels.

---

## 10. Accessibility

- Keep text contrast at least 4.5:1. On white, `--ink` measures 17.86:1 and `--ink-2` measures 6.01:1. White labels against the three `--gradient-cta` stops measure 5.68:1, 4.91:1 and 4.76:1.
- Every icon-only button has an `aria-label`; every step has a visible text label.
- Focus ring: 3px white + 2px `--pink-500`, offset 2px, on every interactive element.
- Keyboard: Tab order follows visual order; arrow keys move within grids; Escape closes dialogs; Enter/Space activates.
- Live regions for countdown, upload, save state, waiting-for-partner.
- `prefers-reduced-motion` honoured.
- Selected state uses ring + check + background, not colour alone.
- Alt text: `Moment 3, you` / `Moment 3, partner`, never "image".

---

## 11. Anti-patterns (do not ship)

- Dark navy backgrounds, neon blue accents, uppercase micro-labels everywhere.
- Generic SaaS: grey dashboard cards, 8px radius, sidebar navigation, data tables.
- Pink gradients on every surface; the gradient is for primary action and the home hero only.
- More than two font weights per screen; more than three type sizes.
- Tiny 12px body copy; 4px-radius cards; heavy drop shadows on every tile.
- Icon-only navigation with no labels.
- Fake features: a paywall that cannot charge, a "video" button with no video, a "Group of 4" tile that cannot start a room. Show them as `Soon` or omit them.
- Auto-playing music or animation.
- Centred paragraphs longer than two lines.

---

## 12. Implementation map

| Concern | File |
| --- | --- |
| Tokens, base styles, font variable | `src/app/globals.css`, `src/app/layout.tsx` |
| Shared UI primitives | `src/components/ui/*` (new) |
| Wizard shell + step rail | `src/components/wizard/*` (new) |
| Home hero | `src/app/page.tsx` |
| Room wizard route/state | `src/app/room/[code]/page.tsx`, `src/components/room/room-client.tsx` |
| Booth/invite/size/frame pickers | `src/components/wizard/steps/*` (new) |
| Invite screen | `src/components/wizard/invite-step.tsx` (new) |
| Get ready | restyle `src/components/camera/synchronized-capture-view.tsx` + new setup panel |
| Pick 4 | `src/components/wizard/pick-step.tsx` (new) + gallery data |
| Filter/decorate | `src/components/wizard/steps/style-step.tsx`, `src/components/wizard/steps/decorate-step.tsx` |
| Final strip render | `src/lib/strip-renderer.ts` + Canvas |
| Done screen | `src/components/wizard/steps/done-step.tsx` and `done-step.module.css` |

Keep Tailwind v4 and CSS Modules. Do not add a component library for this.

---

## 13. Acceptance checklist

- [ ] Every wizard page uses `--bg`, white surfaces and the shared shell.
- [ ] The five-step rail is visible and accurate on every step.
- [ ] Primary CTA uses the pink gradient and is the only pink gradient on the screen.
- [ ] Titles are 34–52px, weight 800, sentence case.
- [ ] Cards use 16–22px radius, 1px `--line`, `--shadow-sm`.
- [ ] Selected states have ring + check + tint.
- [ ] The live strip preview is present from Pick onward.
- [ ] Mobile 375px and desktop 1440px both look intentional.
- [ ] Keyboard, reduced-motion and contrast checks pass.
- [ ] No fake paywall, video, group or print action is clickable.
