import styled from "styled-components";

export const NoticeDiv = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  width: 100%;
  margin-bottom: 12px;
  padding: 8px 8px 8px 14px;
  border: 2px solid var(--coral);
  border-radius: var(--radius);
  background: var(--coral-pale);
  color: var(--coral-ink);
  text-align: left;
  button {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 36px;
    height: 36px;
  }
`;

export const TxDiv = styled.div`
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  max-width: 460px;
  padding: 12px 16px;
  border: 2px solid var(--ink);
  border-radius: var(--radius);
  background: var(--paper);
  text-align: left;
  .spinner {
    flex-shrink: 0;
    width: 24px;
    height: 24px;
    border: 3px solid var(--line);
    border-top-color: var(--ink);
    border-radius: 50%;
    animation: spin 0.9s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
`;
