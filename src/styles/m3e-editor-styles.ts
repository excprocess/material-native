import { css } from 'lit';

/**
 * Shared visual editor layout & spacing styles across all M3E card editors.
 * Ensures consistent single-row toggle alignment, uniform vertical rhythm,
 * and clean monospace template inputs across Content, Interactions, and Optional panels.
 */
export const m3eEditorStyles = css`
  :host {
    display: block;
  }

  .editor-root {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  ha-expansion-panel {
    display: block;
    --expansion-panel-content-padding: 0;
  }

  .panel-body {
    padding: 12px 16px 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .m3e-editor-stack {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .m3e-editor-toggle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 44px;
    padding: 4px 0;
  }

  .m3e-editor-template-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 4px;
  }

  .m3e-editor-field-label {
    font-size: 13px;
    font-weight: 500;
    color: var(--primary-text-color, var(--md-sys-color-on-surface, #e3e2e6));
  }

  .m3e-editor-template-input {
    width: 100%;
    min-height: 76px;
    padding: 10px 12px;
    box-sizing: border-box;
    border-radius: 10px;
    border: 1px solid var(--divider-color, var(--md-sys-color-outline-variant, #44474e));
    background: var(--secondary-background-color, var(--md-sys-color-surface-container-high, #29292f));
    color: var(--primary-text-color, var(--md-sys-color-on-surface, #e3e2e6));
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12.5px;
    line-height: 1.45;
    resize: vertical;
    outline: none;
  }

  .m3e-editor-template-input:focus {
    border-color: var(--primary-color, var(--md-sys-color-primary, #a8c7fa));
  }

  .m3e-editor-helper {
    font-size: 12px;
    line-height: 1.35;
    color: var(--secondary-text-color, var(--md-sys-color-on-surface-variant, #c4c6d0));
  }
`;
