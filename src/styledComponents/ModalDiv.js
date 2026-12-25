import styled from "styled-components";

export const ModalDialog = styled.dialog`
  width: calc(100% - 32px);
  max-width: ${(props) => (props.$wide ? "640px" : "480px")};
  max-height: calc(100vh - 32px);
  margin: auto;
  padding: 0;
  overflow: auto;
  border: 3px solid var(--ink);
  border-radius: 16px;
  background: var(--paper);
  color: var(--ink);
  text-align: left;
  &::backdrop {
    background: rgba(0, 0, 0, 0.5);
  }

  .modal-content {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 20px;
  }
  .modal-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  h2 {
    font-size: 1.3rem;
    font-weight: 800;
  }
  .close {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    margin: -8px -8px -8px 0;
    font-size: 1.5rem;
  }
  ol {
    display: grid;
    gap: 6px;
    padding-left: 1.4em;
    list-style: decimal;
  }
  .rules-image {
    max-width: 320px;
    width: 100%;
    height: auto;
    margin: -12px auto;
  }
  .modal-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 6px;
  }
`;
