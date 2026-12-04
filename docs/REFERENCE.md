# Reference screenshots (local only)

**Status:** local design reference. The images live in `docs/reference/` and are **gitignored on purpose** — they are not part of the repository and must not be committed.

Use them for layout, hierarchy, spacing, colour and tone. Do not copy the reference brand, the people in the photos, the `getangie.com` footer, or any third-party ad/payment content.

The written contract stays [DESIGN.md](DESIGN.md) and [UI_CLONE_SPEC.md](UI_CLONE_SPEC.md). These images are the visual ground truth where the two disagree.

---

## 1. File map

| File | Screen | Step rail | Milestone | Notes |
| --- | --- | --- | --- | --- |
| `1.png` | Home — `Photobooth` | none | M1 | Pink→violet gradient, white card, hanging strip, Start/Join, three upcoming tiles |
| `2.png` | Pick a booth | none | M1 | Six cards: Classic, Christmas, Birthday, Vintage, Meme, Namsan |
| `3.png` | Send this code to your partner | none | M1 | Five code tiles, Copy link, Share, waiting line, “Take photos alone instead” |
| `4.png` | Pick a size | Frame active | M1 | 4 cut, 2 × 2, 2 cut, Polaroid; 4 cut selected |
| `5.png` | Pick a frame | Frame active | M1 | Category chips + seven colours; Pink hovered |
| `6.png` | Get ready | Frame done, Shoot active | M2 | Split camera, Background/Face filter tabs, circular backgrounds, toolbar, six slots |
| `7.png` | Pick your 4 | Pick active | M2 | Six thumbnails with numbered badges + live pink strip on the right |
| `8.png` | Pick a filter | Style active | M3 | Eight filters, Original selected, live strip on the left |
| `9.png` | Decorate | Style active | M3 | Stickers / Draw / Text tabs, 5×5 sticker grid, pagination, Finish |
| `10.png` | Done with HD + video paywall modal | Done active | **Not in scope** | Visual reference for the modal only. No payment integration. Ignore ads and “$1/$3” offers. |
| `11.png` | Your strip is ready | Done active | M3 | Download + save/share panel. Video, Instagram, print and games are **Soon / omit**. |

The reference set has **no Shoot/countdown screen** and **no mobile screenshots**.
- Shoot: use [UI_CLONE_SPEC.md](UI_CLONE_SPEC.md) §8 and the existing `SynchronizedCaptureView`.
- Mobile: 375px behaviour is defined in [DESIGN.md](DESIGN.md) §9, not in these images.

---

## 2. Flow order

The screenshots run:

```
Home → Pick a booth → Invite → Pick a size → Pick a frame → Get ready
     → Pick your 4 → Pick a filter → Decorate → Done
```

`UI_CLONE_SPEC.md` currently lists **size → frame → invite**. The screenshots put **invite before size/frame**, and show the step rail only once size/frame begins (Frame active).

**Decision:** follow the screenshots — booth, then invite, then size, then frame. The partner can join while the host is still choosing the strip. Do not build an invite screen that blocks size/frame.

If this is changed later, update both this file and `UI_CLONE_SPEC.md` §1/§6.

---

## 3. What to copy and what not to

Copy:
- the light canvas, white card, pink gradient CTA and pill shapes;
- the five-step rail with completed checks and the active ring;
- the strip preview proportions, frame inset and footer date;
- the one-headline / one-subtitle / one-choice-surface layout;
- the spacing rhythm and the mobile-first stacking.

Do not copy:
- the `getangie.com` footer or any reference branding — use your own;
- the photos of real people;
- the paywall, prices, “Buy 1 get 1”, video, Instagram, print or game cards as working features;
- third-party ad placeholders visible in `10.png` / `11.png`.

Anything in the screenshots that cannot work in this backend is labelled `Soon` or omitted. See `MVP_SCOPE.md` §3.

---

## 4. For build agents

Before building a screen:

1. Read this file and open the matching image from `docs/reference/`.
2. Read `docs/DESIGN.md` and the matching section of `docs/UI_CLONE_SPEC.md`.
3. Treat the image as visual intent, not as copy to transcribe.
4. Never run `git add` on `docs/reference/`; it is ignored on purpose.
5. If the folder is missing (fresh clone or worktree), say so in the report and fall back to the written specs.

The images are only present on the local machine where they were added. A new clone or worktree will not have them.
