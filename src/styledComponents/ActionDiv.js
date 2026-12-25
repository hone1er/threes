import styled from "styled-components";

/** Keeps its height so the dice do not jump between turns. */
export const ActionDiv = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 72px;
  > button {
    min-width: min(280px, 100%);
    min-height: 52px;
    font-size: 1.1rem;
  }
  > p {
    max-width: 46ch;
    font-size: 0.95rem;
  }
  .hint,
  .timer {
    color: var(--muted);
    font-size: 0.85rem;
  }
  .quick-picks {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }
`;
