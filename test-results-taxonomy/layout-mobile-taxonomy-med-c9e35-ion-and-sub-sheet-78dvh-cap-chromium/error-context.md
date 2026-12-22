# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: layout.spec.ts >> mobile taxonomy: media player fullscreen (long title + Cast safe-area), auto-promotion, and sub-sheet 78dvh cap
- Location: tests\layout.spec.ts:3560:1

# Error details

```
Error: expect(received).toBeLessThanOrEqual(expected)

Expected: <= 1
Received:    10.169733047485352
```

# Page snapshot

```yaml
- main [ref=e2]:
  - slider "Bedroom Light" [ref=e4] [cursor=pointer]:
    - generic:
      - generic:
        - generic:
          - generic: Bedroom Light
          - generic: On · 71%
  - slider "Living Group" [ref=e7] [cursor=pointer]:
    - generic [ref=e8]:
      - generic:
        - generic: Living Group
        - generic: 3 on · 75%
      - button "Apri luci del gruppo" [ref=e9]
  - button "Living Thermostat, Heat 22" [ref=e13] [cursor=pointer]:
    - generic [ref=e18]:
      - generic [ref=e19]: Living Thermostat
      - generic [ref=e20]: Heat 22
  - button "Test Track, Test Artist" [ref=e25] [cursor=pointer]:
    - generic [ref=e26]:
      - button "cast Cast Speaker 1" [ref=e28]:
        - generic "cast" [ref=e29]
        - generic [ref=e32]: Cast Speaker 1
      - generic [ref=e33]:
        - generic [ref=e34]:
          - generic [ref=e35]: Test Track
          - generic [ref=e36]: Test Artist
        - button "Pausa" [ref=e37]
      - generic [ref=e41]:
        - button "Traccia precedente" [ref=e42]
        - slider "Avanzamento riproduzione" [ref=e45]
        - button "Traccia successiva" [ref=e46]
  - generic [ref=e50]:
    - generic:
      - generic [ref=e51]:
        - button "Living Media playing · Cast Speaker 1" [ref=e52] [cursor=pointer]:
          - generic [ref=e56]:
            - generic [ref=e57]: Living Media
            - generic [ref=e58]: playing · Cast Speaker 1
        - button "Off" [pressed] [ref=e60] [cursor=pointer]
      - generic [ref=e63]:
        - application "Navigation touchpad" [ref=e64]
        - group "Volume" [ref=e65]:
          - button "Volume up" [ref=e66] [cursor=pointer]
          - button "Mute" [ref=e69] [cursor=pointer]
          - button "Volume down" [ref=e72] [cursor=pointer]
      - generic [ref=e75]:
        - button "Back" [ref=e76] [cursor=pointer]
        - button "Home" [ref=e79] [cursor=pointer]
        - button "Assistant" [ref=e82] [cursor=pointer]
      - generic [ref=e88]:
        - button "Previous" [ref=e89] [cursor=pointer]
        - button "Play" [pressed] [ref=e92] [cursor=pointer]
        - button "Pause" [ref=e95] [cursor=pointer]
        - button "Next" [ref=e99] [cursor=pointer]
      - button "Sources Cast Speaker 1" [ref=e104] [cursor=pointer]:
        - generic [ref=e106]:
          - generic [ref=e107]: Sources
          - generic [ref=e108]: Cast Speaker 1
  - button "Desk Power Strip, 2 on" [ref=e111] [cursor=pointer]:
    - generic [ref=e116]:
      - generic [ref=e117]: Desk Power Strip
      - generic [ref=e118]: 2 on
  - button "Long Selector, Option 1" [ref=e123] [cursor=pointer]:
    - generic [ref=e129]:
      - generic [ref=e130]: Long Selector
      - generic [ref=e131]: Option 1
  - button "Washer State, washing" [ref=e136] [cursor=pointer]:
    - generic [ref=e142]:
      - generic [ref=e143]: Washer State
      - generic [ref=e144]: washing
  - button "Emiliano Home" [ref=e150] [cursor=pointer]:
    - generic [ref=e156]:
      - generic [ref=e157]: Emiliano
      - generic [ref=e158]: Home
  - button "Temperature, 21.4°C • 58%" [ref=e160] [cursor=pointer]:
    - generic [ref=e165]:
      - generic [ref=e166]: Temperature
      - generic [ref=e167]: 21.4°C • 58%
  - button "Living Media, Playing" [ref=e172] [cursor=pointer]:
    - generic [ref=e177]:
      - generic [ref=e178]: Living Media
      - generic [ref=e179]: Playing
  - switch "Use cross-device services" [ref=e185] [cursor=pointer]
  - button "Spotify, Idle" [ref=e194] [cursor=pointer]:
    - generic [ref=e199]:
      - generic [ref=e200]: Spotify
      - generic [ref=e201]: Idle
  - button "Spotify, Idle" [ref=e206] [cursor=pointer]:
    - generic [ref=e211]:
      - generic [ref=e212]: Spotify
      - generic [ref=e213]: Idle
  - generic [ref=e218]:
    - generic:
      - button "Washer State washing" [ref=e219] [cursor=pointer]:
        - generic [ref=e221]: Washer State
        - generic [ref=e222]: washing
      - listbox "Washer State" [ref=e223]:
        - option "12:45 washing 20m" [ref=e224] [cursor=pointer]:
          - generic [ref=e225]: 12:45
          - generic [ref=e229]:
            - generic [ref=e230]: washing
            - generic [ref=e231]: 20m
        - option "12:05 washing 40m" [ref=e232] [cursor=pointer]:
          - generic [ref=e233]: 12:05
          - generic [ref=e237]:
            - generic [ref=e238]: washing
            - generic [ref=e239]: 40m
        - option "11:35 washing 30m" [ref=e240] [cursor=pointer]:
          - generic [ref=e241]: 11:35
          - generic [ref=e245]:
            - generic [ref=e246]: washing
            - generic [ref=e247]: 30m
        - option "11:05 washing 30m" [ref=e248] [cursor=pointer]:
          - generic [ref=e249]: 11:05
          - generic [ref=e253]:
            - generic [ref=e254]: washing
            - generic [ref=e255]: 30m
  - generic [ref=e256]:
    - generic [ref=e257]: Upcoming • 1 alarm
    - generic [ref=e258]:
      - generic [ref=e259] [cursor=pointer]:
        - generic:
          - switch "Disable alarm" [checked] [ref=e262]
          - generic [ref=e264]:
            - generic [ref=e265]: 07:00
            - generic [ref=e266]: Every day • Wake up
      - button "New Alexa alarm" [ref=e267] [cursor=pointer]:
        - generic [ref=e269]: New
  - generic [ref=e270]:
    - generic [ref=e271]: Upcoming • 2 alarms
    - generic [ref=e272]:
      - generic [ref=e273] [cursor=pointer]:
        - generic:
          - switch "Disable alarm" [checked] [ref=e276]
          - generic [ref=e278]:
            - generic [ref=e279]: 07:15
            - generic [ref=e280]: Weekdays • Work
      - generic [ref=e281] [cursor=pointer]:
        - generic:
          - switch "Enable alarm" [ref=e284]
          - generic [ref=e286]:
            - generic [ref=e287]: 09:30
            - generic [ref=e288]: Weekends • Weekend
      - button "New Alexa alarm" [ref=e289] [cursor=pointer]:
        - generic [ref=e291]: New
  - generic [ref=e292]:
    - generic [ref=e293]: Upcoming • 3 alarms
    - generic [ref=e294]:
      - generic [ref=e295] [cursor=pointer]:
        - generic:
          - switch "Disable alarm" [checked] [ref=e298]
          - generic [ref=e300]:
            - generic [ref=e301]: 06:45
            - generic [ref=e302]: Every day • Gym
      - generic [ref=e303] [cursor=pointer]:
        - generic:
          - switch "Disable alarm" [checked] [ref=e306]
          - generic [ref=e308]:
            - generic [ref=e309]: 08:00
            - generic [ref=e310]: Weekdays • Standup
      - generic [ref=e311] [cursor=pointer]:
        - generic:
          - switch "Enable alarm" [ref=e314]
          - generic [ref=e316]:
            - generic [ref=e317]: 10:00
            - generic [ref=e318]: Weekends • Brunch
      - button "New Alexa alarm" [ref=e319] [cursor=pointer]:
        - generic [ref=e321]: New
  - button "Alarmo Casa, Disarmed" [ref=e323] [cursor=pointer]:
    - generic [ref=e329]:
      - generic [ref=e330]: Alarmo Casa
      - generic [ref=e331]: Disarmed
  - button "Alarmo Garage, Armed_away" [ref=e336] [cursor=pointer]:
    - generic [ref=e342]:
      - generic [ref=e343]: Alarmo Garage
      - generic [ref=e344]: Armed_away
  - button "Portainer CPU, 12.4%" [ref=e349] [cursor=pointer]:
    - generic [ref=e355]:
      - generic [ref=e356]: Portainer CPU
      - generic [ref=e357]: 12.4%
```

# Test source

```ts
  3599 |     document.body.appendChild(media);
  3600 |     await media.updateComplete;
  3601 |     media.open();
  3602 |     await media.updateComplete;
  3603 |     await new Promise((r) => setTimeout(r, 350));
  3604 | 
  3605 |     const mDlg = media.shadowRoot?.querySelector('m3e-dialog') as any;
  3606 |     const mNative = mDlg?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLElement | null;
  3607 |     mNative?.style.setProperty('--m3e-runtime-safe-top', '36px');
  3608 |     await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  3609 | 
  3610 |     const mSurface = mDlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement;
  3611 |     const mRect = mSurface.getBoundingClientRect();
  3612 |     const mRadius = getComputedStyle(mSurface).borderTopLeftRadius;
  3613 |     const mClose = media.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement;
  3614 |     const mCloseTopBefore = mClose.getBoundingClientRect().top;
  3615 | 
  3616 |     // Open Cast sub-sheet (15 sources) & verify cap + safe-area
  3617 |     const castBtn = media.shadowRoot?.querySelector('.cast-pill-btn') as HTMLElement | null;
  3618 |     castBtn?.click();
  3619 |     await media.updateComplete;
  3620 |     await new Promise((r) => setTimeout(r, 350));
  3621 | 
  3622 |     const castSub = media.shadowRoot?.querySelector('m3e-sub-sheet') as any;
  3623 |     const castSurface = castSub?.shadowRoot?.querySelector('.sheet') as HTMLElement | null;
  3624 |     const castTop = castSurface ? castSurface.getBoundingClientRect().top : 0;
  3625 |     const mCloseTopWithCast = mClose.getBoundingClientRect().top;
  3626 | 
  3627 |     // Close Cast sub-sheet & verify safe-area unchanged
  3628 |     const castClose = castSub?.shadowRoot?.querySelector('button.close-btn') as HTMLElement | null;
  3629 |     castClose?.click();
  3630 |     await media.updateComplete;
  3631 |     await new Promise((r) => setTimeout(r, 350));
  3632 |     const mCloseTopAfterCast = mClose.getBoundingClientRect().top;
  3633 |     media.remove();
  3634 | 
  3635 |     // 2. Auto-promotion on <m3e-dialog mobile-mode="auto">
  3636 |     const tallDlg = document.createElement('m3e-dialog') as any;
  3637 |     const tallBody = document.createElement('div');
  3638 |     tallBody.slot = 'primary';
  3639 |     tallBody.style.height = '760px';
  3640 |     tallDlg.appendChild(tallBody);
  3641 |     document.body.appendChild(tallDlg);
  3642 |     tallDlg.open = true;
  3643 |     await tallDlg.updateComplete;
  3644 |     await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  3645 |     await new Promise((r) => setTimeout(r, 200));
  3646 |     const tallNative = tallDlg.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLElement;
  3647 |     const tallSurface = tallDlg.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement;
  3648 |     const tallTop = tallSurface.getBoundingClientRect().top;
  3649 |     const tallPromoted = tallNative.classList.contains('is-mobile-fullscreen');
  3650 |     tallDlg.remove();
  3651 | 
  3652 |     // Short dialog stays bottom sheet with rounded corners
  3653 |     const shortDlg = document.createElement('m3e-dialog') as any;
  3654 |     const shortBody = document.createElement('div');
  3655 |     shortBody.slot = 'primary';
  3656 |     shortBody.style.height = '180px';
  3657 |     shortDlg.appendChild(shortBody);
  3658 |     document.body.appendChild(shortDlg);
  3659 |     shortDlg.open = true;
  3660 |     await shortDlg.updateComplete;
  3661 |     await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  3662 |     await new Promise((r) => setTimeout(r, 200));
  3663 |     const shortNative = shortDlg.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLElement;
  3664 |     const shortSurface = shortDlg.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement;
  3665 |     const shortPromoted = shortNative.classList.contains('is-mobile-fullscreen');
  3666 |     const shortRadius = parseFloat(getComputedStyle(shortSurface).borderTopLeftRadius);
  3667 |     shortDlg.remove();
  3668 | 
  3669 |     return {
  3670 |       mTop: mRect.top,
  3671 |       mHeight: mRect.height,
  3672 |       mRadius,
  3673 |       mCloseTopBefore,
  3674 |       mCloseTopWithCast,
  3675 |       mCloseTopAfterCast,
  3676 |       castTop,
  3677 |       tallTop,
  3678 |       tallPromoted,
  3679 |       shortPromoted,
  3680 |       shortRadius,
  3681 |     };
  3682 |   });
  3683 | 
  3684 |   // 1. Media Player fullscreen
  3685 |   expect(res.mTop).toBeLessThanOrEqual(1);
  3686 |   expect(res.mHeight).toBeGreaterThanOrEqual(840);
  3687 |   expect(res.mRadius).toBe('0px');
  3688 |   expect(res.mCloseTopBefore).toBeGreaterThanOrEqual(36);
  3689 |   expect(Math.abs(res.mCloseTopWithCast - res.mCloseTopBefore)).toBeLessThanOrEqual(1);
  3690 |   expect(Math.abs(res.mCloseTopAfterCast - res.mCloseTopBefore)).toBeLessThanOrEqual(1);
  3691 | 
  3692 |   // 2. Sub-sheet cap (distinct gap below status bar)
  3693 |   if (res.castTop > 0) {
  3694 |     expect(res.castTop).toBeGreaterThanOrEqual(36 + 70);
  3695 |   }
  3696 | 
  3697 |   // 3. Auto-promotion one-way
  3698 |   expect(res.tallPromoted).toBe(true);
> 3699 |   expect(res.tallTop).toBeLessThanOrEqual(1);
       |                       ^ Error: expect(received).toBeLessThanOrEqual(expected)
  3700 |   expect(res.shortPromoted).toBe(false);
  3701 |   expect(res.shortRadius).toBeGreaterThanOrEqual(20);
  3702 |   expect(pageErrors).toEqual([]);
  3703 | });
  3704 | 
  3705 | 
```