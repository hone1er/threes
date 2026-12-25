import styled from "styled-components";

export const ChatDiv = styled.section`
  display: flex;
  flex-direction: column;
  padding-top: 20px;

  h2 {
    padding-bottom: 6px;
    font-size: 1.1rem;
    font-weight: 700;
  }
  ul {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
    min-height: 80px;
    padding: 12px 0;
    overflow-y: auto;
    border-top: 2px solid var(--ink);
  }
  li {
    max-width: 85%;
  }
  .event {
    align-self: center;
    max-width: 100%;
    color: var(--muted);
    font-size: 0.875rem;
  }
  .mine {
    align-self: flex-end;
  }
  .theirs {
    align-self: flex-start;
  }
  .from {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 4px 0;
    font-size: 0.875rem;
    font-weight: 600;
  }
  .bubble {
    width: fit-content;
    padding: 7px 12px;
    border-radius: 14px;
    background: var(--shade);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .mine .bubble {
    margin-left: auto;
    background: var(--ink);
    color: #fff;
  }

  .gif {
    width: 220px;
    max-width: 100%;
    font-size: 0.8rem;
    iframe {
      width: 100%;
      height: 165px;
      border-radius: var(--radius);
      background: var(--shade);
    }
  }
  .preview {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 8px 0;
    button {
      width: 36px;
      height: 36px;
      font-size: 1.4rem;
    }
  }

  form {
    display: flex;
    gap: 8px;
  }
`;
