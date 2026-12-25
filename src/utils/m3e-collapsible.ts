import { css } from 'lit';

/**
 * Shared smooth accordion / collapsible CSS (`grid-template-rows: 0fr <-> 1fr` + opacity + chevron 180deg).
 * Reused across Calendar (`All day` time fields), Mealie Recipe Popup, and Mealie Cooking Mode.
 */
export const m3eCollapsibleStyles = css`
  .m3e-collapsible {
    display: grid;
    grid-template-rows: 0fr;
    opacity: 0;
    transition:
      grid-template-rows 260ms cubic-bezier(0.2, 0, 0, 1),
      opacity 190ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-collapsible.is-open {
    grid-template-rows: 1fr;
    opacity: 1;
  }

  .m3e-collapsible-inner {
    overflow: hidden;
    min-height: 0;
  }

  .m3e-collapsible-chevron {
    transition: transform 240ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-collapsible-trigger[aria-expanded='true'] .m3e-collapsible-chevron,
  .m3e-collapsible-chevron.is-open {
    transform: rotate(180deg);
  }

  @media (prefers-reduced-motion: reduce) {
    .m3e-collapsible,
    .m3e-collapsible-chevron {
      transition: none;
    }
  }
`;
