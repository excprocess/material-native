# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: layout.spec.ts >> two-phase close keeps height, options, and opacity=1 mid-exit on remote Sources & light Scenes
- Location: tests\layout.spec.ts:3032:1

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
        - option "21:54 washing 20m" [ref=e224] [cursor=pointer]:
          - generic [ref=e225]: 21:54
          - generic [ref=e229]:
            - generic [ref=e230]: washing
            - generic [ref=e231]: 20m
        - option "21:14 washing 40m" [ref=e232] [cursor=pointer]:
          - generic [ref=e233]: 21:14
          - generic [ref=e237]:
            - generic [ref=e238]: washing
            - generic [ref=e239]: 40m
        - option "20:44 washing 30m" [ref=e240] [cursor=pointer]:
          - generic [ref=e241]: 20:44
          - generic [ref=e245]:
            - generic [ref=e246]: washing
            - generic [ref=e247]: 30m
        - option "20:14 washing 30m" [ref=e248] [cursor=pointer]:
          - generic [ref=e249]: 20:14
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
  3088 |       show_source: true,
  3089 |     });
  3090 |     document.body.appendChild(remote);
  3091 |     await remote.updateComplete;
  3092 | 
  3093 |     const srcTrigger = remote.shadowRoot?.querySelector('m3e-single-selector')?.shadowRoot?.querySelector('button.m3e-selector-trigger') as HTMLElement | null;
  3094 |     srcTrigger?.click();
  3095 |     await remote.updateComplete;
  3096 |     await new Promise((r) => setTimeout(r, 350));
  3097 | 
  3098 |     const remoteDlg = remote.shadowRoot?.querySelector('m3e-dialog') as any;
  3099 |     const remoteSurface = remoteDlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
  3100 |     const remoteOpt = remote.shadowRoot?.querySelector('m3e-option-selector');
  3101 |     const remoteHeightBefore = remoteSurface?.getBoundingClientRect().height ?? 0;
  3102 |     const remoteOptsBefore = remoteOpt?.shadowRoot?.querySelectorAll('.opt-row, button').length ?? 0;
  3103 | 
  3104 |     const remoteCloseBtn = remote.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement | null;
  3105 |     remoteCloseBtn?.click();
  3106 |     await new Promise((r) => setTimeout(r, 60));
  3107 | 
  3108 |     const remoteMidHeight = remoteSurface?.getBoundingClientRect().height ?? 0;
  3109 |     const remoteMidY = readTranslateY(remoteSurface);
  3110 |     const remoteMidOpacity = remoteSurface ? parseFloat(getComputedStyle(remoteSurface).opacity) : 0;
  3111 |     const remoteMidOpts = remote.shadowRoot?.querySelector('m3e-option-selector')?.shadowRoot?.querySelectorAll('.opt-row, button').length ?? 0;
  3112 | 
  3113 |     await new Promise((r) => setTimeout(r, 350));
  3114 |     const remoteClosedOpen = Boolean(remoteDlg?.open);
  3115 |     remote.remove();
  3116 | 
  3117 |     // 2. m3e-light-card -> Scenes
  3118 |     const light = document.createElement('m3e-light-card') as any;
  3119 |     light.hass = hass;
  3120 |     light.setConfig({
  3121 |       type: 'custom:m3e-light-card',
  3122 |       entity: 'light.test_neon',
  3123 |     });
  3124 |     document.body.appendChild(light);
  3125 |     await light.updateComplete;
  3126 | 
  3127 |     light.openPopup();
  3128 |     await light.updateComplete;
  3129 |     await new Promise((r) => setTimeout(r, 350));
  3130 | 
  3131 |     const lightCtrl = light.shadowRoot?.querySelector('m3e-light-control');
  3132 |     const pickerBtn = lightCtrl?.shadowRoot?.querySelector('button.swatch-picker-btn, button.picker-btn, button[aria-label*="Scene"], button[aria-label*="scene"], button[aria-label*="Effett"], button[aria-label*="effect"]') as HTMLElement | null;
  3133 |     pickerBtn?.click();
  3134 |     await light.updateComplete;
  3135 |     await new Promise((r) => setTimeout(r, 350));
  3136 | 
  3137 |     const lightSub = light.shadowRoot?.querySelector('m3e-sub-sheet') as any;
  3138 |     const lightSurface = lightSub?.shadowRoot?.querySelector('.sub-sheet, .m3e-sub-sheet-surface') as HTMLElement | null;
  3139 |     const lightOpt = lightSub?.querySelector('m3e-option-selector');
  3140 |     const lightHeightBefore = lightSurface?.getBoundingClientRect().height ?? 0;
  3141 |     const lightOptsBefore = lightOpt?.shadowRoot?.querySelectorAll('.opt-row, button').length ?? 0;
  3142 | 
  3143 |     const lightCloseBtn = lightSub?.shadowRoot?.querySelector('.sub-sheet-close, button.m3e-close-btn, .m3e-ph-lead-btn') as HTMLElement | null;
  3144 |     lightCloseBtn?.click();
  3145 |     await new Promise((r) => setTimeout(r, 60));
  3146 | 
  3147 |     const lightMidSurface = light.shadowRoot?.querySelector('m3e-sub-sheet')?.shadowRoot?.querySelector('.sub-sheet, .m3e-sub-sheet-surface') as HTMLElement | null;
  3148 |     const lightMidHeight = lightMidSurface?.getBoundingClientRect().height ?? 0;
  3149 |     const lightMidY = readTranslateY(lightMidSurface);
  3150 |     const lightMidOpacity = lightMidSurface ? parseFloat(getComputedStyle(lightMidSurface).opacity) : 0;
  3151 |     const lightMidOpts = light.shadowRoot?.querySelector('m3e-sub-sheet m3e-option-selector')?.shadowRoot?.querySelectorAll('.opt-row, button').length ?? 0;
  3152 | 
  3153 |     await new Promise((r) => setTimeout(r, 350));
  3154 |     const lightClosedStillMounted = Boolean(light.shadowRoot?.querySelector('m3e-sub-sheet'));
  3155 |     light.remove();
  3156 | 
  3157 |     return {
  3158 |       remoteHeightBefore,
  3159 |       remoteOptsBefore,
  3160 |       remoteMidHeight,
  3161 |       remoteMidY,
  3162 |       remoteMidOpacity,
  3163 |       remoteMidOpts,
  3164 |       remoteClosedOpen,
  3165 |       lightHeightBefore,
  3166 |       lightOptsBefore,
  3167 |       lightMidHeight,
  3168 |       lightMidY,
  3169 |       lightMidOpacity,
  3170 |       lightMidOpts,
  3171 |       lightClosedStillMounted,
  3172 |     };
  3173 |   });
  3174 | 
  3175 |   // Remote Sources assertions
  3176 |   expect(probe.remoteHeightBefore).toBeGreaterThan(180);
  3177 |   expect(probe.remoteOptsBefore).toBeGreaterThan(0);
  3178 |   expect(Math.abs(probe.remoteMidHeight - probe.remoteHeightBefore)).toBeLessThanOrEqual(4);
  3179 |   expect(probe.remoteMidY).toBeGreaterThan(0);
  3180 |   expect(probe.remoteMidOpacity).toBe(1);
  3181 |   expect(probe.remoteMidOpts).toBeGreaterThan(0);
  3182 |   expect(probe.remoteClosedOpen).toBe(false);
  3183 | 
  3184 |   // Light Scenes assertions
  3185 |   expect(probe.lightHeightBefore).toBeGreaterThan(180);
  3186 |   expect(probe.lightOptsBefore).toBeGreaterThan(0);
  3187 |   expect(Math.abs(probe.lightMidHeight - probe.lightHeightBefore)).toBeLessThanOrEqual(4);
> 3188 |   expect(probe.lightMidY).toBeGreaterThan(0);
       |                           ^ Error: expect(received).toBeGreaterThan(expected)
  3189 |   expect(probe.lightMidOpacity).toBe(1);
  3190 |   expect(probe.lightMidOpts).toBeGreaterThan(0);
  3191 |   expect(probe.lightClosedStillMounted).toBe(false);
  3192 | 
  3193 |   expect(pageErrors).toEqual([]);
  3194 | });
  3195 | 
  3196 | 
```