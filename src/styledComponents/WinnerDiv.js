import styled from "styled-components";

export const WinnerDiv = styled.div`
  &.big h2 {
    padding: 10px 22px;
    border-radius: var(--radius);
    background: var(--ink);
    color: var(--lime);
    font-size: clamp(1.5rem, 4vw, 2.4rem);
    font-weight: 800;
    line-height: 1.2;
    animation: pop 0.4s cubic-bezier(0.2, 1.4, 0.4, 1);
  }
  &.big p {
    margin-top: 10px;
  }
  .fairness {
    margin-top: 8px;
    font-size: 0.8rem;
    color: var(--muted);
    text-align: left;
  }
  .fairness summary {
    cursor: pointer;
  }
  .fairness code {
    word-break: break-all;
    font-size: 0.75rem;
  }
  @keyframes pop {
    from {
      transform: scale(0.8);
    }
  }
`;
