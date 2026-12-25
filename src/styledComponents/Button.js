import styled from "styled-components";

// Without a type, a button inside a form submits it
export const Button = styled.button.attrs(({ type }) => ({
  type: type || "button",
}))`
  display: inline-flex;
  flex-shrink: 0;
  justify-content: center;
  align-items: center;
  min-width: 44px;
  min-height: 44px;
  padding: 0 14px;
  border: 2px solid var(--ink);
  border-radius: var(--radius);
  background: var(--paper);
  color: var(--ink);
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  svg {
    width: 20px;
    height: 20px;
  }
  &:hover:not(:disabled) {
    background: var(--lime);
  }
  &:active:not(:disabled) {
    transform: translateY(1px);
  }
  &:disabled {
    border-color: var(--line);
    background: var(--shade);
    color: var(--muted);
    cursor: not-allowed;
  }
`;
