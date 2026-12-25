import styled from "styled-components";

export const TableDiv = styled.section`
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 20px;
  min-height: 420px;
  padding: 32px 20px;
  overflow-y: auto;
  border: 3px solid var(--ink);
  border-radius: 16px;
  background: var(--lime-pale);
  text-align: center;
  h1 {
    font-size: clamp(1.4rem, 3.2vw, 2rem);
    font-weight: 800;
    line-height: 1.2;
    text-wrap: balance;
  }
  .turn-score strong {
    font-size: 1.25rem;
  }

  @media (max-width: 860px) {
    min-height: 340px;
    padding: 24px 12px;
  }
`;
