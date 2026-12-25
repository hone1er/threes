import styled from "styled-components";

export const PlayerDiv = styled.li`
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--line);
  &.current {
    background: var(--lime);
  }
  &.winner {
    background: var(--ink);
    color: var(--lime);
    .status,
    .bet {
      color: inherit;
    }
  }
  &.away .name {
    color: var(--muted);
  }
  .who {
    flex: 1;
    min-width: 0;
  }
  .name {
    font-weight: 600;
  }
  .badge {
    margin-left: 6px;
    padding: 1px 6px;
    border: 1px solid currentColor;
    border-radius: 999px;
    font-size: 0.7rem;
    font-weight: 600;
    opacity: 0.75;
    vertical-align: middle;
  }
  .status,
  .bet {
    color: #55524d;
    font-size: 0.875rem;
  }
  .kick {
    margin-left: 8px;
    padding: 0 6px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: transparent;
    color: var(--coral-ink);
    font-size: 0.75rem;
    cursor: pointer;
  }
  .kick:hover:not(:disabled) {
    border-color: var(--coral-ink);
  }
  .numbers {
    text-align: right;
  }
  .score {
    font-size: 1.4rem;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
  }
`;
