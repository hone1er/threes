import styled from "styled-components";

export const ScoreBoardDiv = styled.section`
  .heading {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    padding-bottom: 6px;
  }
  h2 {
    font-size: 1.1rem;
    font-weight: 700;
  }
  ul {
    max-height: 38vh;
    overflow-y: auto;
    border-top: 2px solid var(--ink);
  }

  @media (max-width: 860px) {
    padding-top: 20px;
    ul {
      max-height: none;
    }
  }
`;
