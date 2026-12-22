# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: layout.spec.ts >> 6 upgrades: Activity history, thermostat dial >= 300px, gradual edge-fade, media shadow, sensor fullscreen stability, builtin history overlay
- Location: tests\layout.spec.ts:3319:1

# Error details

```
Error: expect(received).toBeGreaterThanOrEqual(expected)

Expected: >= 18
Received:    NaN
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
        - option "10:40 washing 20m" [ref=e224] [cursor=pointer]:
          - generic [ref=e225]: 10:40
          - generic [ref=e229]:
            - generic [ref=e230]: washing
            - generic [ref=e231]: 20m
        - option "10:00 washing 40m" [ref=e232] [cursor=pointer]:
          - generic [ref=e233]: 10:00
          - generic [ref=e237]:
            - generic [ref=e238]: washing
            - generic [ref=e239]: 40m
        - option "09:30 washing 30m" [ref=e240] [cursor=pointer]:
          - generic [ref=e241]: 09:30
          - generic [ref=e245]:
            - generic [ref=e246]: washing
            - generic [ref=e247]: 30m
        - option "09:00 washing 30m" [ref=e248] [cursor=pointer]:
          - generic [ref=e249]: 09:00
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
  3419 |     document.body.appendChild(lightEl);
  3420 |     await lightEl.updateComplete;
  3421 |     const strip = lightEl.shadowRoot?.querySelector('.glance-strip') as HTMLElement;
  3422 |     const readFade = async (left: number) => {
  3423 |       strip.scrollLeft = left;
  3424 |       strip.dispatchEvent(new Event('scroll'));
  3425 |       await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  3426 |       return parseFloat(strip.style.getPropertyValue('--_m3e-fade-l') || '0');
  3427 |     };
  3428 |     fadeVals.push(await readFade(0), await readFade(10), await readFade(40));
  3429 |     const maxFadeSize = parseFloat(getComputedStyle(strip).getPropertyValue('--m3e-scroll-fade-size') || '14');
  3430 |     scroller.remove();
  3431 |     lightEl.remove();
  3432 | 
  3433 |     // 4. Media Player artwork shadow clearance
  3434 |     const media = document.createElement('m3e-media-popup') as any;
  3435 |     media.hass = hass;
  3436 |     media.entityId = 'media_player.salon';
  3437 |     document.body.appendChild(media);
  3438 |     await media.updateComplete;
  3439 |     media.open();
  3440 |     await media.updateComplete;
  3441 |     await new Promise((r) => setTimeout(r, 350));
  3442 |     const mediaDlg = media.shadowRoot?.querySelector('m3e-dialog');
  3443 |     const mediaBody = mediaDlg?.shadowRoot?.querySelector('.m3e-dialog-body') as HTMLElement | null;
  3444 |     const artwork = media.shadowRoot?.querySelector('.artwork-frame') as HTMLElement | null;
  3445 |     const artworkTopGap =
  3446 |       artwork && mediaBody ? artwork.getBoundingClientRect().top - mediaBody.getBoundingClientRect().top : -1;
  3447 |     media.remove();
  3448 | 
  3449 |     // 5. Sensor temperature popup mobile fullscreen stability across D/W/M/3M
  3450 |     const sensor = document.createElement('m3e-status-card') as any;
  3451 |     sensor.hass = hass;
  3452 |     sensor.setConfig({ type: 'custom:m3e-status-card', entity: 'sensor.temp_salon' });
  3453 |     document.body.appendChild(sensor);
  3454 |     await sensor.updateComplete;
  3455 |     sensor.openPopup();
  3456 |     await sensor.updateComplete;
  3457 |     await new Promise((r) => setTimeout(r, 350));
  3458 |     const sDlg = sensor.shadowRoot?.querySelector('m3e-dialog');
  3459 |     const sNative = sDlg?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLElement | null;
  3460 |     sNative?.style.setProperty('--m3e-runtime-safe-top', '36px');
  3461 |     await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  3462 |     const sSurface = sDlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
  3463 |     const sClose = sensor.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement | null;
  3464 |     const heights: number[] = [];
  3465 |     const tops: number[] = [];
  3466 |     const hChart = sensor.shadowRoot?.querySelector('m3e-history-chart');
  3467 |     const rangeBtns = Array.from(hChart?.shadowRoot?.querySelectorAll('button') ?? []).slice(0, 4) as HTMLElement[];
  3468 |     heights.push(sSurface?.getBoundingClientRect().height ?? 0);
  3469 |     tops.push(sClose?.getBoundingClientRect().top ?? 0);
  3470 |     for (const btn of rangeBtns) {
  3471 |       btn.click();
  3472 |       await new Promise((r) => setTimeout(r, 80));
  3473 |       heights.push(sSurface?.getBoundingClientRect().height ?? 0);
  3474 |       tops.push(sClose?.getBoundingClientRect().top ?? 0);
  3475 |     }
  3476 | 
  3477 |     // 6. Builtin history header button opens M3 overlay (NOT hass-more-info)
  3478 |     let moreInfoFired = false;
  3479 |     const onMoreInfo = () => { moreInfoFired = true; };
  3480 |     window.addEventListener('hass-more-info', onMoreInfo, true);
  3481 |     const parentTopBefore = sClose?.getBoundingClientRect().top ?? 0;
  3482 |     const historyBtn = sensor.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-actions button') as HTMLElement | null;
  3483 |     historyBtn?.click();
  3484 |     await new Promise((r) => setTimeout(r, 300));
  3485 |     const overlay = document.querySelector('m3e-multistate-popup[data-m3e-history-overlay="1"]') as any;
  3486 |     const overlayOpened = Boolean(overlay?.shadowRoot?.querySelector('m3e-dialog')?.hasAttribute('open'));
  3487 |     overlay?.close?.();
  3488 |     await new Promise((r) => setTimeout(r, 350));
  3489 |     const parentStillOpen = Boolean(sDlg?.hasAttribute('open'));
  3490 |     const parentTopAfter = sClose?.getBoundingClientRect().top ?? 0;
  3491 |     window.removeEventListener('hass-more-info', onMoreInfo, true);
  3492 |     sensor.remove();
  3493 |     overlay?.remove();
  3494 | 
  3495 |     return {
  3496 |       dayHeader,
  3497 |       cardRadius: cardCS ? parseFloat(cardCS.borderTopLeftRadius) : 0,
  3498 |       cardMinHeight: cardCS ? parseFloat(cardCS.minHeight) : 0,
  3499 |       iconBg,
  3500 |       hasTitle,
  3501 |       hasMeta,
  3502 |       dialWidth: dialRect.width,
  3503 |       dialRight: dialRect.right,
  3504 |       fadeVals,
  3505 |       maxFadeSize,
  3506 |       artworkTopGap,
  3507 |       heights,
  3508 |       tops,
  3509 |       moreInfoFired,
  3510 |       overlayOpened,
  3511 |       parentStillOpen,
  3512 |       parentTopBefore,
  3513 |       parentTopAfter,
  3514 |     };
  3515 |   });
  3516 | 
  3517 |   // 1. Multi-State History Activity
  3518 |   expect(res.dayHeader).toBe(true);
> 3519 |   expect(res.cardRadius).toBeGreaterThanOrEqual(18);
       |                          ^ Error: expect(received).toBeGreaterThanOrEqual(expected)
  3520 |   expect(res.cardMinHeight).toBeGreaterThanOrEqual(70);
  3521 |   expect(res.iconBg).toBe('rgba(0, 0, 0, 0)');
  3522 |   expect(res.hasTitle).toBe(true);
  3523 |   expect(res.hasMeta).toBe(true);
  3524 | 
  3525 |   // 2. Thermostat dial
  3526 |   expect(res.dialWidth).toBeGreaterThanOrEqual(300);
  3527 |   expect(res.dialRight).toBeLessThanOrEqual(390);
  3528 | 
  3529 |   // 3. Gradual edge-fade
  3530 |   expect(res.fadeVals[0]).toBe(0);
  3531 |   expect(res.fadeVals[1]).toBeGreaterThan(0);
  3532 |   expect(res.fadeVals[2]).toBeGreaterThan(res.fadeVals[1]);
  3533 |   expect(res.maxFadeSize).toBeLessThanOrEqual(14);
  3534 | 
  3535 |   // 4. Media artwork shadow clearance
  3536 |   expect(res.artworkTopGap).toBeGreaterThanOrEqual(18);
  3537 | 
  3538 |   // 5. Sensor fullscreen stability
  3539 |   for (const h of res.heights) {
  3540 |     expect(Math.abs(h - res.heights[0])).toBeLessThanOrEqual(1);
  3541 |   }
  3542 |   for (const t of res.tops) {
  3543 |     expect(t).toBeGreaterThanOrEqual(36);
  3544 |   }
  3545 | 
  3546 |   // 6. Builtin history button -> M3 overlay
  3547 |   expect(res.moreInfoFired).toBe(false);
  3548 |   expect(res.overlayOpened).toBe(true);
  3549 |   expect(res.parentStillOpen).toBe(true);
  3550 |   expect(Math.abs(res.parentTopAfter - res.parentTopBefore)).toBeLessThanOrEqual(1);
  3551 |   expect(pageErrors).toEqual([]);
  3552 | });
  3553 | 
  3554 | 
```