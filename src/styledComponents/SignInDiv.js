import styled from "styled-components";

export const SignInDiv = styled.main`
  display: flex;
  flex-direction: column;
  gap: 28px;
  max-width: 920px;
  margin: 0 auto;
  padding: 16px 20px 40px;

  h2 {
    margin-bottom: 14px;
    font-size: 1.3rem;
    font-weight: 800;
  }
  small {
    color: var(--muted);
    font-size: 0.875rem;
    font-weight: 400;
  }

  .wallet {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 10px;
    min-height: 44px;
  }
  header {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    text-align: center;
    img {
      width: min(560px, 100%);
      height: auto;
    }
    h1 {
      max-width: 34ch;
      font-size: clamp(1.15rem, 3vw, 1.45rem);
      font-weight: 600;
      line-height: 1.35;
      text-wrap: balance;
    }
  }
  .messages:empty {
    display: none;
  }
  .messages > * {
    margin-right: auto;
    margin-left: auto;
  }

  .callout {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 14px 16px;
    border: 3px solid var(--ink);
    border-radius: 16px;
    background: var(--lime-pale);
  }

  .columns {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 40px;
    @media (max-width: 720px) {
      grid-template-columns: minmax(0, 1fr);
      gap: 32px;
    }
  }

  .empty {
    color: var(--muted);
  }
  .gameList {
    max-height: 420px;
    overflow-y: auto;
    li {
      border-bottom: 1px solid var(--line);
    }
    .invite {
      padding: 0 12px;
      border: 2px solid var(--ink);
      border-radius: var(--radius);
      background: var(--lime-pale);
    }
    form {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 8px 12px;
      align-items: center;
      padding: 10px 2px;
    }
    input {
      grid-column: 1 / -1;
    }
    .password-row {
      grid-column: 1 / -1;
      display: flex;
      gap: 8px;
      input {
        flex: 1;
        min-width: 0;
      }
    }
    .about {
      color: var(--muted);
      font-size: 0.9rem;
    }
    .name {
      overflow: hidden;
      color: var(--ink);
      font-size: 1rem;
      font-weight: 600;
      text-overflow: ellipsis;
      white-space: nowrap;
      svg {
        display: inline;
        vertical-align: -2px;
      }
    }
  }

  .columns > section:last-child form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .field {
    display: grid;
    gap: 6px;
    font-weight: 600;
    .password-row {
      display: flex;
      gap: 8px;
      input {
        flex: 1;
        min-width: 0;
      }
    }
  }
  .radio-btn-div {
    display: grid;
    gap: 8px;
    legend {
      margin-bottom: 6px;
      font-weight: 600;
    }
    label {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 32px;
    }
  }

  footer {
    padding-top: 16px;
    border-top: 1px solid var(--line);
    color: var(--muted);
    font-size: 0.9rem;
  }
`;
