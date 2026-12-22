# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: layout.spec.ts >> 6 upgrades: Activity history, thermostat dial >= 300px, gradual edge-fade, media shadow, sensor fullscreen stability, builtin history overlay
- Location: tests\layout.spec.ts:3319:1

# Error details

```
Error: expect(received).toBeGreaterThan(expected)

Expected: > 0
Received:   0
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
        - option "10:42 washing 20m" [ref=e224] [cursor=pointer]:
          - generic [ref=e225]: 10:42
          - generic [ref=e229]:
            - generic [ref=e230]: washing
            - generic [ref=e231]: 20m
        - option "10:02 washing 40m" [ref=e232] [cursor=pointer]:
          - generic [ref=e233]: 10:02
          - generic [ref=e237]:
            - generic [ref=e238]: washing
            - generic [ref=e239]: 40m
        - option "09:32 washing 30m" [ref=e240] [cursor=pointer]:
          - generic [ref=e241]: 09:32
          - generic [ref=e245]:
            - generic [ref=e246]: washing
            - generic [ref=e247]: 30m
        - option "09:02 washing 30m" [ref=e248] [cursor=pointer]:
          - generic [ref=e249]: 09:02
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
  3433 |     lightEl.remove();
  3434 | 
  3435 |     // 4. Media Player artwork shadow clearance
  3436 |     const media = document.createElement('m3e-media-popup') as any;
  3437 |     media.hass = hass;
  3438 |     media.entityId = 'media_player.salon';
  3439 |     document.body.appendChild(media);
  3440 |     await media.updateComplete;
  3441 |     media.open();
  3442 |     await media.updateComplete;
  3443 |     await new Promise((r) => setTimeout(r, 350));
  3444 |     const mediaDlg = media.shadowRoot?.querySelector('m3e-dialog');
  3445 |     const mediaBody = mediaDlg?.shadowRoot?.querySelector('.m3e-dialog-body') as HTMLElement | null;
  3446 |     const artwork = media.shadowRoot?.querySelector('.artwork-frame') as HTMLElement | null;
  3447 |     const artworkTopGap =
  3448 |       artwork && mediaBody ? artwork.getBoundingClientRect().top - mediaBody.getBoundingClientRect().top : -1;
  3449 |     media.remove();
  3450 | 
  3451 |     // 5. Sensor temperature popup mobile fullscreen stability across D/W/M/3M
  3452 |     const sensor = document.createElement('m3e-status-card') as any;
  3453 |     sensor.hass = hass;
  3454 |     sensor.setConfig({ type: 'custom:m3e-status-card', entity: 'sensor.temp_salon' });
  3455 |     document.body.appendChild(sensor);
  3456 |     await sensor.updateComplete;
  3457 |     sensor.openPopup();
  3458 |     await sensor.updateComplete;
  3459 |     await new Promise((r) => setTimeout(r, 350));
  3460 |     const sDlg = sensor.shadowRoot?.querySelector('m3e-dialog');
  3461 |     const sNative = sDlg?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLElement | null;
  3462 |     sNative?.style.setProperty('--m3e-runtime-safe-top', '36px');
  3463 |     await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  3464 |     const sSurface = sDlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
  3465 |     const sClose = sensor.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement | null;
  3466 |     const heights: number[] = [];
  3467 |     const tops: number[] = [];
  3468 |     const hChart = sensor.shadowRoot?.querySelector('m3e-history-chart');
  3469 |     const rangeBtns = Array.from(hChart?.shadowRoot?.querySelectorAll('button') ?? []).slice(0, 4) as HTMLElement[];
  3470 |     heights.push(sSurface?.getBoundingClientRect().height ?? 0);
  3471 |     tops.push(sClose?.getBoundingClientRect().top ?? 0);
  3472 |     for (const btn of rangeBtns) {
  3473 |       btn.click();
  3474 |       await new Promise((r) => setTimeout(r, 80));
  3475 |       heights.push(sSurface?.getBoundingClientRect().height ?? 0);
  3476 |       tops.push(sClose?.getBoundingClientRect().top ?? 0);
  3477 |     }
  3478 | 
  3479 |     // 6. Builtin history header button opens M3 overlay (NOT hass-more-info)
  3480 |     let moreInfoFired = false;
  3481 |     const onMoreInfo = () => { moreInfoFired = true; };
  3482 |     window.addEventListener('hass-more-info', onMoreInfo, true);
  3483 |     const parentTopBefore = sClose?.getBoundingClientRect().top ?? 0;
  3484 |     const historyBtn = sensor.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-actions button') as HTMLElement | null;
  3485 |     historyBtn?.click();
  3486 |     await new Promise((r) => setTimeout(r, 300));
  3487 |     const overlay = document.querySelector('m3e-multistate-popup[data-m3e-history-overlay="1"]') as any;
  3488 |     const overlayOpened = Boolean(overlay?.shadowRoot?.querySelector('m3e-dialog')?.hasAttribute('open'));
  3489 |     overlay?.close?.();
  3490 |     await new Promise((r) => setTimeout(r, 350));
  3491 |     const parentStillOpen = Boolean(sDlg?.hasAttribute('open'));
  3492 |     const parentTopAfter = sClose?.getBoundingClientRect().top ?? 0;
  3493 |     window.removeEventListener('hass-more-info', onMoreInfo, true);
  3494 |     sensor.remove();
  3495 |     overlay?.remove();
  3496 | 
  3497 |     return {
  3498 |       dayHeader,
  3499 |       cardRadius,
  3500 |       cardMinHeight,
  3501 |       iconBg,
  3502 |       hasTitle,
  3503 |       hasMeta,
  3504 |       dialWidth: dialRect.width,
  3505 |       dialRight: dialRect.right,
  3506 |       fadeVals,
  3507 |       maxFadeSize,
  3508 |       artworkTopGap,
  3509 |       heights,
  3510 |       tops,
  3511 |       moreInfoFired,
  3512 |       overlayOpened,
  3513 |       parentStillOpen,
  3514 |       parentTopBefore,
  3515 |       parentTopAfter,
  3516 |     };
  3517 |   });
  3518 | 
  3519 |   // 1. Multi-State History Activity
  3520 |   expect(res.dayHeader).toBe(true);
  3521 |   expect(res.cardRadius).toBeGreaterThanOrEqual(18);
  3522 |   expect(res.cardMinHeight).toBeGreaterThanOrEqual(70);
  3523 |   expect(res.iconBg).toBe('rgba(0, 0, 0, 0)');
  3524 |   expect(res.hasTitle).toBe(true);
  3525 |   expect(res.hasMeta).toBe(true);
  3526 | 
  3527 |   // 2. Thermostat dial
  3528 |   expect(res.dialWidth).toBeGreaterThanOrEqual(300);
  3529 |   expect(res.dialRight).toBeLessThanOrEqual(390);
  3530 | 
  3531 |   // 3. Gradual edge-fade
  3532 |   expect(res.fadeVals[0]).toBe(0);
> 3533 |   expect(res.fadeVals[1]).toBeGreaterThan(0);
       |                           ^ Error: expect(received).toBeGreaterThan(expected)
  3534 |   expect(res.fadeVals[2]).toBeGreaterThan(res.fadeVals[1]);
  3535 |   expect(res.maxFadeSize).toBeLessThanOrEqual(14);
  3536 | 
  3537 |   // 4. Media artwork shadow clearance
  3538 |   expect(res.artworkTopGap).toBeGreaterThanOrEqual(18);
  3539 | 
  3540 |   // 5. Sensor fullscreen stability
  3541 |   for (const h of res.heights) {
  3542 |     expect(Math.abs(h - res.heights[0])).toBeLessThanOrEqual(1);
  3543 |   }
  3544 |   for (const t of res.tops) {
  3545 |     expect(t).toBeGreaterThanOrEqual(36);
  3546 |   }
  3547 | 
  3548 |   // 6. Builtin history button -> M3 overlay
  3549 |   expect(res.moreInfoFired).toBe(false);
  3550 |   expect(res.overlayOpened).toBe(true);
  3551 |   expect(res.parentStillOpen).toBe(true);
  3552 |   expect(Math.abs(res.parentTopAfter - res.parentTopBefore)).toBeLessThanOrEqual(1);
  3553 |   expect(pageErrors).toEqual([]);
  3554 | });
  3555 | 
  3556 | 
```