# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: layout.spec.ts >> status card: show_chevron false reclaims width, Alert Mode tonal colors & pulse, and alert editor
- Location: tests\layout.spec.ts:2796:1

# Error details

```
Error: expect(received).not.toBe(expected) // Object.is equality

Expected: not "rgb(27, 27, 30)"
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
        - option "21:01 washing 20m" [ref=e224] [cursor=pointer]:
          - generic [ref=e225]: 21:01
          - generic [ref=e229]:
            - generic [ref=e230]: washing
            - generic [ref=e231]: 20m
        - option "20:21 washing 40m" [ref=e232] [cursor=pointer]:
          - generic [ref=e233]: 20:21
          - generic [ref=e237]:
            - generic [ref=e238]: washing
            - generic [ref=e239]: 40m
        - option "19:51 washing 30m" [ref=e240] [cursor=pointer]:
          - generic [ref=e241]: 19:51
          - generic [ref=e245]:
            - generic [ref=e246]: washing
            - generic [ref=e247]: 30m
        - option "19:21 washing 30m" [ref=e248] [cursor=pointer]:
          - generic [ref=e249]: 19:21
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
  2822 | 
  2823 |     const wrap = document.createElement('div');
  2824 |     wrap.style.width = '180px';
  2825 |     const card = document.createElement('m3e-status-card') as any;
  2826 |     card.hass = makeHass('off', '40');
  2827 |     card.setConfig({
  2828 |       type: 'custom:m3e-status-card',
  2829 |       entity: 'binary_sensor.test_door',
  2830 |       show_chevron: true,
  2831 |     });
  2832 |     wrap.appendChild(card);
  2833 |     document.body.appendChild(wrap);
  2834 |     await card.updateComplete;
  2835 | 
  2836 |     const chevronWith = Boolean(card.shadowRoot?.querySelector('.tile-chevron'));
  2837 |     const titleWidthWith = (card.shadowRoot?.querySelector('.tile-title') as HTMLElement | null)?.getBoundingClientRect().width ?? 0;
  2838 | 
  2839 |     card.setConfig({
  2840 |       type: 'custom:m3e-status-card',
  2841 |       entity: 'binary_sensor.test_door',
  2842 |       show_chevron: false,
  2843 |     });
  2844 |     await card.updateComplete;
  2845 | 
  2846 |     const chevronWithout = Boolean(card.shadowRoot?.querySelector('.tile-chevron'));
  2847 |     const titleWidthWithout = (card.shadowRoot?.querySelector('.tile-title') as HTMLElement | null)?.getBoundingClientRect().width ?? 0;
  2848 |     const defaultBg = getComputedStyle(card.shadowRoot?.querySelector('ha-card.status-tile') as HTMLElement).backgroundColor;
  2849 | 
  2850 |     // 2A. Textual Alert Mode (inactive vs active without pulse vs active with pulse)
  2851 |     card.setConfig({
  2852 |       type: 'custom:m3e-status-card',
  2853 |       entity: 'binary_sensor.test_door',
  2854 |       alert: { enabled: true, operator: '==', value: 'on, problem', tone: 'error', pulse: false },
  2855 |     });
  2856 |     await card.updateComplete;
  2857 |     const inactiveAlert = card.shadowRoot?.querySelector('ha-card.status-tile')?.classList.contains('m3e-alert-active') ?? false;
  2858 | 
  2859 |     card.hass = makeHass('on', '40');
  2860 |     await card.updateComplete;
  2861 |     const textAlertActive = card.shadowRoot?.querySelector('ha-card.status-tile')?.classList.contains('m3e-alert-active') ?? false;
  2862 |     const textAlertTone = card.shadowRoot?.querySelector('ha-card.status-tile')?.classList.contains('m3e-alert-tone-error') ?? false;
  2863 |     const textAlertPulseOff = card.shadowRoot?.querySelector('ha-card.status-tile')?.classList.contains('m3e-alert-pulse') ?? false;
  2864 |     const textAlertBg = getComputedStyle(card.shadowRoot?.querySelector('ha-card.status-tile') as HTMLElement).backgroundColor;
  2865 | 
  2866 |     // 2B. Numeric threshold Alert Mode with pulse: true & tertiary tone
  2867 |     card.setConfig({
  2868 |       type: 'custom:m3e-status-card',
  2869 |       entity: 'sensor.test_temp',
  2870 |       alert: { enabled: true, operator: '>', value: 50, tone: 'tertiary', pulse: true },
  2871 |     });
  2872 |     card.hass = makeHass('off', '55');
  2873 |     await card.updateComplete;
  2874 |     const numAlertActive = card.shadowRoot?.querySelector('ha-card.status-tile')?.classList.contains('m3e-alert-active') ?? false;
  2875 |     const numAlertTone = card.shadowRoot?.querySelector('ha-card.status-tile')?.classList.contains('m3e-alert-tone-tertiary') ?? false;
  2876 |     const numAlertPulseOn = card.shadowRoot?.querySelector('ha-card.status-tile')?.classList.contains('m3e-alert-pulse') ?? false;
  2877 | 
  2878 |     // 3. <m3e-alert-mode-editor> interaction
  2879 |     const editor = document.createElement('m3e-alert-mode-editor') as any;
  2880 |     editor.hass = makeHass('on', '55');
  2881 |     editor.value = { enabled: true, operator: '==', value: 'on', tone: 'error', pulse: false };
  2882 |     const emitted: any[] = [];
  2883 |     editor.addEventListener('m3e-alert-changed', (e: any) => {
  2884 |       emitted.push(e.detail.value);
  2885 |       editor.value = e.detail.value;
  2886 |     });
  2887 |     wrap.appendChild(editor);
  2888 |     await editor.updateComplete;
  2889 | 
  2890 |     const primaryChip = editor.shadowRoot?.querySelector('button.tone-chip[data-tone="primary"]') as HTMLElement | null;
  2891 |     primaryChip?.click();
  2892 |     await editor.updateComplete;
  2893 |     const afterTone = emitted[emitted.length - 1];
  2894 | 
  2895 |     wrap.remove();
  2896 | 
  2897 |     return {
  2898 |       chevronWith,
  2899 |       chevronWithout,
  2900 |       titleWidthWith,
  2901 |       titleWidthWithout,
  2902 |       defaultBg,
  2903 |       inactiveAlert,
  2904 |       textAlertActive,
  2905 |       textAlertTone,
  2906 |       textAlertPulseOff,
  2907 |       textAlertBg,
  2908 |       numAlertActive,
  2909 |       numAlertTone,
  2910 |       numAlertPulseOn,
  2911 |       afterTone,
  2912 |     };
  2913 |   });
  2914 | 
  2915 |   expect(res.chevronWith).toBe(true);
  2916 |   expect(res.chevronWithout).toBe(false);
  2917 |   expect(res.titleWidthWithout).toBeGreaterThan(res.titleWidthWith);
  2918 |   expect(res.inactiveAlert).toBe(false);
  2919 |   expect(res.textAlertActive).toBe(true);
  2920 |   expect(res.textAlertTone).toBe(true);
  2921 |   expect(res.textAlertPulseOff).toBe(false);
> 2922 |   expect(res.textAlertBg).not.toBe(res.defaultBg);
       |                               ^ Error: expect(received).not.toBe(expected) // Object.is equality
  2923 |   expect(res.numAlertActive).toBe(true);
  2924 |   expect(res.numAlertTone).toBe(true);
  2925 |   expect(res.numAlertPulseOn).toBe(true);
  2926 |   expect(res.afterTone?.tone).toBe('primary');
  2927 |   expect(res.afterTone?.enabled).toBe(true);
  2928 |   expect(pageErrors).toEqual([]);
  2929 | });
  2930 | 
  2931 | 
```