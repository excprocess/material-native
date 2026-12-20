# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: layout.spec.ts >> alarmo-popup renders 4-col Portainer mode row, blocks unready WS modes with 12px+badge+highlight, opens PIN/Confirm footer sub-sheet, and switches area
- Location: tests\layout.spec.ts:1591:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "Alarmo Garage"
Received: "Alarmo Casa"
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
        - option "20:54 washing 20m" [ref=e224] [cursor=pointer]:
          - generic [ref=e225]: 20:54
          - generic [ref=e229]:
            - generic [ref=e230]: washing
            - generic [ref=e231]: 20m
        - option "20:14 washing 40m" [ref=e232] [cursor=pointer]:
          - generic [ref=e233]: 20:14
          - generic [ref=e237]:
            - generic [ref=e238]: washing
            - generic [ref=e239]: 40m
        - option "19:44 washing 30m" [ref=e240] [cursor=pointer]:
          - generic [ref=e241]: 19:44
          - generic [ref=e245]:
            - generic [ref=e246]: washing
            - generic [ref=e247]: 30m
        - option "19:14 washing 30m" [ref=e248] [cursor=pointer]:
          - generic [ref=e249]: 19:14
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
  - generic [active] [ref=e322]:
    - button "Alarmo Casa, Disarmed" [ref=e323] [cursor=pointer]:
      - generic [ref=e329]:
        - generic [ref=e330]: Alarmo Casa
        - generic [ref=e331]: Disarmed
    - dialog [ref=e336]:
      - generic [ref=e338]:
        - generic [ref=e340]:
          - button "Close" [ref=e341] [cursor=pointer]
          - generic [ref=e343]:
            - generic [ref=e344]: Alarmo Casa
            - generic [ref=e345]: Emiliano • Adesso
          - button "History" [ref=e347] [cursor=pointer]
        - generic [ref=e351]:
          - generic [ref=e352]: Disarmed
          - generic [ref=e356]: Porta Ingresso
          - generic [ref=e360]:
            - button "Bypass open" [pressed] [ref=e361] [cursor=pointer]
            - button "Skip delay" [ref=e364] [cursor=pointer]
          - generic [ref=e367]:
            - button "Home" [ref=e368] [cursor=pointer]
            - button "Away" [ref=e371] [cursor=pointer]
            - button "Night" [ref=e374] [cursor=pointer]
            - button "Vacation" [ref=e377] [cursor=pointer]
          - button "Alarm area Alarmo Casa" [ref=e381] [cursor=pointer]:
            - generic [ref=e384]:
              - generic [ref=e385]: Alarm area
              - generic [ref=e386]: Alarmo Casa
  - button "Alarmo Garage, Armed_away" [ref=e389] [cursor=pointer]:
    - generic [ref=e395]:
      - generic [ref=e396]: Alarmo Garage
      - generic [ref=e397]: Armed_away
  - button "Portainer CPU, 12.4%" [ref=e402] [cursor=pointer]:
    - generic [ref=e408]:
      - generic [ref=e409]: Portainer CPU
      - generic [ref=e410]: 12.4%
```

# Test source

```ts
  1625 |   const blockedCheck = await page.evaluate(() => {
  1626 |     const sr = document
  1627 |       .querySelector('[data-testid="card-alarmo-pin"]')
  1628 |       ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
  1629 |     const awayBtn = sr?.querySelector('.mode-btn[data-mode="armed_away"]');
  1630 |     const badgeText = awayBtn?.querySelector('.blocked-badge')?.textContent?.trim() ?? '';
  1631 |     const sensorsHighlighted = sr?.querySelector('.sensors-section')?.classList.contains('is-highlighted') ?? false;
  1632 |     const subOpen = Boolean((sr?.querySelector('m3e-sub-sheet') as any)?.open);
  1633 |     return { badgeText, sensorsHighlighted, subOpen };
  1634 |   });
  1635 | 
  1636 |   expect(gridCheck.cols).toBe(4);
  1637 |   expect(gridCheck.btnH).toBeGreaterThanOrEqual(64);
  1638 |   expect(gridCheck.awayRadius).toBe(12);
  1639 |   expect(gridCheck.hasSkipChip).toBe(true);
  1640 |   expect(blockedCheck.badgeText).toBe('!');
  1641 |   expect(blockedCheck.sensorsHighlighted).toBe(true);
  1642 |   expect(blockedCheck.subOpen).toBe(false);
  1643 | 
  1644 |   // Enable Bypass open (force) and tap armed_away -> opens PIN sub-sheet with dynamic dots & full-width footer Confirm
  1645 |   await page.evaluate(() => {
  1646 |     const sr = document
  1647 |       .querySelector('[data-testid="card-alarmo-pin"]')
  1648 |       ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
  1649 |     (sr?.querySelector('.ctx-chip.is-force') as HTMLElement | null)?.click();
  1650 |   });
  1651 |   await page.waitForTimeout(80);
  1652 |   await page.evaluate(() => {
  1653 |     const sr = document
  1654 |       .querySelector('[data-testid="card-alarmo-pin"]')
  1655 |       ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
  1656 |     (sr?.querySelector('.mode-btn[data-mode="armed_away"]') as HTMLElement | null)?.click();
  1657 |   });
  1658 |   await page.waitForTimeout(350);
  1659 | 
  1660 |   // Enter 5 digits on keypad (no 4-digit cap)
  1661 |   const pinCheck = await page.evaluate(() => {
  1662 |     const sr = document
  1663 |       .querySelector('[data-testid="card-alarmo-pin"]')
  1664 |       ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
  1665 |     const subOpen = Boolean((sr?.querySelector('m3e-sub-sheet') as any)?.open);
  1666 |     const keys = Array.from(sr?.querySelectorAll('.keypad-key') ?? []) as HTMLElement[];
  1667 |     const key1 = keys.find((k) => k.textContent?.trim() === '1');
  1668 |     for (let i = 0; i < 5; i++) key1?.click();
  1669 |     const confirmRect = sr?.querySelector('.primary-confirm-btn')?.getBoundingClientRect();
  1670 |     return {
  1671 |       subOpen,
  1672 |       confirmWidth: confirmRect?.width ?? 0,
  1673 |       confirmHeight: confirmRect?.height ?? 0,
  1674 |     };
  1675 |   });
  1676 |   await page.waitForTimeout(80);
  1677 | 
  1678 |   const dotCount = await page.evaluate(() => {
  1679 |     const sr = document
  1680 |       .querySelector('[data-testid="card-alarmo-pin"]')
  1681 |       ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
  1682 |     return sr?.querySelectorAll('.pin-dot').length ?? 0;
  1683 |   });
  1684 |   expect(pinCheck.subOpen).toBe(true);
  1685 |   expect(pinCheck.confirmWidth).toBeGreaterThanOrEqual(200);
  1686 |   expect(pinCheck.confirmHeight).toBeGreaterThanOrEqual(48);
  1687 |   expect(dotCount).toBe(5);
  1688 | 
  1689 |   // Close sub-sheet, then switch area via Single Selector at bottom
  1690 |   await page.evaluate(() => {
  1691 |     const sr = document
  1692 |       .querySelector('[data-testid="card-alarmo-pin"]')
  1693 |       ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
  1694 |     const sub = sr?.querySelector('m3e-sub-sheet') as HTMLElement | null;
  1695 |     sub?.dispatchEvent(new CustomEvent('m3e-close', { bubbles: false, composed: false }));
  1696 |   });
  1697 |   await page.waitForTimeout(350);
  1698 | 
  1699 |   await page.evaluate(() => {
  1700 |     const sr = document
  1701 |       .querySelector('[data-testid="card-alarmo-pin"]')
  1702 |       ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
  1703 |     const singleSel = sr?.querySelector('m3e-single-selector');
  1704 |     (singleSel?.shadowRoot?.querySelector('.selector-pill') as HTMLElement | null)?.click();
  1705 |   });
  1706 |   await page.waitForTimeout(300);
  1707 | 
  1708 |   await page.evaluate(() => {
  1709 |     const sr = document
  1710 |       .querySelector('[data-testid="card-alarmo-pin"]')
  1711 |       ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
  1712 |     const optSel = sr?.querySelector('m3e-option-selector');
  1713 |     const rows = Array.from(optSel?.shadowRoot?.querySelectorAll('.opt-row') ?? []) as HTMLElement[];
  1714 |     rows[1]?.click();
  1715 |   });
  1716 |   await page.waitForTimeout(350);
  1717 | 
  1718 |   const switchedTitle = await page.evaluate(() => {
  1719 |     const sr = document
  1720 |       .querySelector('[data-testid="card-alarmo-pin"]')
  1721 |       ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
  1722 |     const hdr = sr?.querySelector('m3e-popup-header') as any;
  1723 |     return hdr?.defaultTitle ?? '';
  1724 |   });
> 1725 |   expect(switchedTitle).toBe('Alarmo Garage');
       |                         ^ Error: expect(received).toBe(expected) // Object.is equality
  1726 | 
  1727 |   // Close main popup & test desktop 1280x800 + no-PIN card-alarmo-nopin
  1728 |   await page.evaluate(() => {
  1729 |     const popup = document
  1730 |       .querySelector('[data-testid="card-alarmo-pin"]')
  1731 |       ?.shadowRoot?.querySelector('m3e-alarmo-popup') as any;
  1732 |     popup?.close?.();
  1733 |   });
  1734 |   await page.waitForTimeout(350);
  1735 | 
  1736 |   await page.setViewportSize({ width: 1280, height: 800 });
  1737 |   await page.evaluate(() => {
  1738 |     const card = document.querySelector('[data-testid="card-alarmo-nopin"]') as HTMLElement | null;
  1739 |     card?.scrollIntoView({ block: 'center' });
  1740 |     (card?.shadowRoot?.querySelector('ha-card') as HTMLElement | null)?.click();
  1741 |   });
  1742 |   await page.waitForTimeout(350);
  1743 | 
  1744 |   await page.evaluate(() => {
  1745 |     const sr = document
  1746 |       .querySelector('[data-testid="card-alarmo-nopin"]')
  1747 |       ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
  1748 |     (sr?.querySelector('.mode-btn[data-mode="armed_home"]') as HTMLElement | null)?.click();
  1749 |   });
  1750 |   await page.waitForTimeout(350);
  1751 | 
  1752 |   const noPinCheck = await page.evaluate(() => {
  1753 |     const sr = document
  1754 |       .querySelector('[data-testid="card-alarmo-nopin"]')
  1755 |       ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
  1756 |     const sub = sr?.querySelector('m3e-sub-sheet') as HTMLElement | null;
  1757 |     const confirmRect = sr?.querySelector('.primary-confirm-btn')?.getBoundingClientRect();
  1758 |     const cancelRect = sr?.querySelector('.secondary-cancel-btn')?.getBoundingClientRect();
  1759 |     return {
  1760 |       subOpen: Boolean((sub as any)?.open),
  1761 |       borderLeftWidth: sub ? getComputedStyle(sub).borderLeftWidth : '',
  1762 |       hasKeypad: Boolean(sr?.querySelector('.keypad-grid')),
  1763 |       confirmWidth: confirmRect?.width ?? 0,
  1764 |       cancelWidth: cancelRect?.width ?? 0,
  1765 |     };
  1766 |   });
  1767 | 
  1768 |   expect(noPinCheck.subOpen).toBe(true);
  1769 |   expect(noPinCheck.borderLeftWidth).toBe('1px');
  1770 |   expect(noPinCheck.hasKeypad).toBe(false);
  1771 |   expect(noPinCheck.confirmWidth).toBeGreaterThanOrEqual(200);
  1772 |   expect(noPinCheck.cancelWidth).toBeGreaterThanOrEqual(200);
  1773 |   expect(pageErrors).toEqual([]);
  1774 | });
  1775 | 
  1776 | test('closed fullscreen m3e-dialog never renders inline (display: none, height: 0)', async ({
  1777 |   page,
  1778 | }) => {
  1779 |   const pageErrors: string[] = [];
  1780 |   page.on('pageerror', (err) => pageErrors.push(String(err)));
  1781 | 
  1782 |   for (const vp of [
  1783 |     { width: 390, height: 844 },
  1784 |     { width: 1280, height: 800 },
  1785 |   ]) {
  1786 |     await page.setViewportSize(vp);
  1787 |     await waitHarnessReady(page);
  1788 | 
  1789 |     const check = await page.evaluate(async () => {
  1790 |       // 1. Standalone closed <m3e-dialog archetype="fullscreen">
  1791 |       const standalone = document.createElement('m3e-dialog') as any;
  1792 |       standalone.archetype = 'fullscreen';
  1793 |       standalone.open = false;
  1794 |       standalone.innerHTML = '<div style="height: 200px">Hidden</div>';
  1795 |       document.body.appendChild(standalone);
  1796 |       await customElements.whenDefined('m3e-dialog');
  1797 |       await standalone.updateComplete;
  1798 |       const sDlg = standalone.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLDialogElement | null;
  1799 |       const standaloneDisplay = sDlg ? getComputedStyle(sDlg).display : '';
  1800 |       const standaloneHeight = sDlg ? sDlg.getBoundingClientRect().height : -1;
  1801 |       standalone.remove();
  1802 | 
  1803 |       // 2. Existing closed fullscreen popup card (card-popup-collapsing)
  1804 |       const card = document.querySelector('[data-testid="card-popup-collapsing"]');
  1805 |       const cardDlg = card?.shadowRoot
  1806 |         ?.querySelector('m3e-dialog')
  1807 |         ?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLDialogElement | null;
  1808 |       const cardDisplay = cardDlg ? getComputedStyle(cardDlg).display : '';
  1809 |       const cardHeight = cardDlg ? cardDlg.getBoundingClientRect().height : -1;
  1810 | 
  1811 |       return {
  1812 |         hasSDlg: Boolean(sDlg),
  1813 |         hasCardDlg: Boolean(cardDlg),
  1814 |         standaloneDisplay,
  1815 |         standaloneHeight,
  1816 |         cardDisplay,
  1817 |         cardHeight,
  1818 |       };
  1819 |     });
  1820 | 
  1821 |     expect(check).toEqual({
  1822 |       hasSDlg: true,
  1823 |       hasCardDlg: true,
  1824 |       standaloneDisplay: 'none',
  1825 |       standaloneHeight: 0,
```