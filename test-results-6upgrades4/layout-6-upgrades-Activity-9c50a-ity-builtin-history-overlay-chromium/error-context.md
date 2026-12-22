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
        - option "10:43 washing 20m" [ref=e224] [cursor=pointer]:
          - generic [ref=e225]: 10:43
          - generic [ref=e229]:
            - generic [ref=e230]: washing
            - generic [ref=e231]: 20m
        - option "10:03 washing 40m" [ref=e232] [cursor=pointer]:
          - generic [ref=e233]: 10:03
          - generic [ref=e237]:
            - generic [ref=e238]: washing
            - generic [ref=e239]: 40m
        - option "09:33 washing 30m" [ref=e240] [cursor=pointer]:
          - generic [ref=e241]: 09:33
          - generic [ref=e245]:
            - generic [ref=e246]: washing
            - generic [ref=e247]: 30m
        - option "09:03 washing 30m" [ref=e248] [cursor=pointer]:
          - generic [ref=e249]: 09:03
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
  3436 |     lightEl.remove();
  3437 | 
  3438 |     // 4. Media Player artwork shadow clearance
  3439 |     const media = document.createElement('m3e-media-popup') as any;
  3440 |     media.hass = hass;
  3441 |     media.entityId = 'media_player.salon';
  3442 |     document.body.appendChild(media);
  3443 |     await media.updateComplete;
  3444 |     media.open();
  3445 |     await media.updateComplete;
  3446 |     await new Promise((r) => setTimeout(r, 350));
  3447 |     const mediaDlg = media.shadowRoot?.querySelector('m3e-dialog');
  3448 |     const mediaBody = mediaDlg?.shadowRoot?.querySelector('.m3e-dialog-body') as HTMLElement | null;
  3449 |     const artwork = media.shadowRoot?.querySelector('.artwork-frame') as HTMLElement | null;
  3450 |     const artworkTopGap =
  3451 |       artwork && mediaBody ? artwork.getBoundingClientRect().top - mediaBody.getBoundingClientRect().top : -1;
  3452 |     media.remove();
  3453 | 
  3454 |     // 5. Sensor temperature popup mobile fullscreen stability across D/W/M/3M
  3455 |     const sensor = document.createElement('m3e-status-card') as any;
  3456 |     sensor.hass = hass;
  3457 |     sensor.setConfig({ type: 'custom:m3e-status-card', entity: 'sensor.temp_salon' });
  3458 |     document.body.appendChild(sensor);
  3459 |     await sensor.updateComplete;
  3460 |     sensor.openPopup();
  3461 |     await sensor.updateComplete;
  3462 |     await new Promise((r) => setTimeout(r, 350));
  3463 |     const sDlg = sensor.shadowRoot?.querySelector('m3e-dialog');
  3464 |     const sNative = sDlg?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLElement | null;
  3465 |     sNative?.style.setProperty('--m3e-runtime-safe-top', '36px');
  3466 |     await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  3467 |     const sSurface = sDlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
  3468 |     const sClose = sensor.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement | null;
  3469 |     const heights: number[] = [];
  3470 |     const tops: number[] = [];
  3471 |     const hChart = sensor.shadowRoot?.querySelector('m3e-history-chart');
  3472 |     const rangeBtns = Array.from(hChart?.shadowRoot?.querySelectorAll('button') ?? []).slice(0, 4) as HTMLElement[];
  3473 |     heights.push(sSurface?.getBoundingClientRect().height ?? 0);
  3474 |     tops.push(sClose?.getBoundingClientRect().top ?? 0);
  3475 |     for (const btn of rangeBtns) {
  3476 |       btn.click();
  3477 |       await new Promise((r) => setTimeout(r, 80));
  3478 |       heights.push(sSurface?.getBoundingClientRect().height ?? 0);
  3479 |       tops.push(sClose?.getBoundingClientRect().top ?? 0);
  3480 |     }
  3481 | 
  3482 |     // 6. Builtin history header button opens M3 overlay (NOT hass-more-info)
  3483 |     let moreInfoFired = false;
  3484 |     const onMoreInfo = () => { moreInfoFired = true; };
  3485 |     window.addEventListener('hass-more-info', onMoreInfo, true);
  3486 |     const parentTopBefore = sClose?.getBoundingClientRect().top ?? 0;
  3487 |     const historyBtn = sensor.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-actions button') as HTMLElement | null;
  3488 |     historyBtn?.click();
  3489 |     await new Promise((r) => setTimeout(r, 300));
  3490 |     const overlay = document.querySelector('m3e-multistate-popup[data-m3e-history-overlay="1"]') as any;
  3491 |     const overlayOpened = Boolean(overlay?.shadowRoot?.querySelector('m3e-dialog')?.hasAttribute('open'));
  3492 |     overlay?.close?.();
  3493 |     await new Promise((r) => setTimeout(r, 350));
  3494 |     const parentStillOpen = Boolean(sDlg?.hasAttribute('open'));
  3495 |     const parentTopAfter = sClose?.getBoundingClientRect().top ?? 0;
  3496 |     window.removeEventListener('hass-more-info', onMoreInfo, true);
  3497 |     sensor.remove();
  3498 |     overlay?.remove();
  3499 | 
  3500 |     return {
  3501 |       dayHeader,
  3502 |       cardRadius,
  3503 |       cardMinHeight,
  3504 |       iconBg,
  3505 |       hasTitle,
  3506 |       hasMeta,
  3507 |       dialWidth: dialRect.width,
  3508 |       dialRight: dialRect.right,
  3509 |       fadeVals,
  3510 |       maxFadeSize,
  3511 |       artworkTopGap,
  3512 |       heights,
  3513 |       tops,
  3514 |       moreInfoFired,
  3515 |       overlayOpened,
  3516 |       parentStillOpen,
  3517 |       parentTopBefore,
  3518 |       parentTopAfter,
  3519 |     };
  3520 |   });
  3521 | 
  3522 |   // 1. Multi-State History Activity
  3523 |   expect(res.dayHeader).toBe(true);
  3524 |   expect(res.cardRadius).toBeGreaterThanOrEqual(18);
  3525 |   expect(res.cardMinHeight).toBeGreaterThanOrEqual(70);
  3526 |   expect(res.iconBg).toBe('rgba(0, 0, 0, 0)');
  3527 |   expect(res.hasTitle).toBe(true);
  3528 |   expect(res.hasMeta).toBe(true);
  3529 | 
  3530 |   // 2. Thermostat dial
  3531 |   expect(res.dialWidth).toBeGreaterThanOrEqual(300);
  3532 |   expect(res.dialRight).toBeLessThanOrEqual(390);
  3533 | 
  3534 |   // 3. Gradual edge-fade
  3535 |   expect(res.fadeVals[0]).toBe(0);
> 3536 |   expect(res.fadeVals[1]).toBeGreaterThan(0);
       |                           ^ Error: expect(received).toBeGreaterThan(expected)
  3537 |   expect(res.fadeVals[2]).toBeGreaterThan(res.fadeVals[1]);
  3538 |   expect(res.maxFadeSize).toBeLessThanOrEqual(14);
  3539 | 
  3540 |   // 4. Media artwork shadow clearance
  3541 |   expect(res.artworkTopGap).toBeGreaterThanOrEqual(18);
  3542 | 
  3543 |   // 5. Sensor fullscreen stability
  3544 |   for (const h of res.heights) {
  3545 |     expect(Math.abs(h - res.heights[0])).toBeLessThanOrEqual(1);
  3546 |   }
  3547 |   for (const t of res.tops) {
  3548 |     expect(t).toBeGreaterThanOrEqual(36);
  3549 |   }
  3550 | 
  3551 |   // 6. Builtin history button -> M3 overlay
  3552 |   expect(res.moreInfoFired).toBe(false);
  3553 |   expect(res.overlayOpened).toBe(true);
  3554 |   expect(res.parentStillOpen).toBe(true);
  3555 |   expect(Math.abs(res.parentTopAfter - res.parentTopBefore)).toBeLessThanOrEqual(1);
  3556 |   expect(pageErrors).toEqual([]);
  3557 | });
  3558 | 
  3559 | 
```