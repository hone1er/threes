import styled from "styled-components";

export const EthInput = styled.form`
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  width: 100%;
  max-width: 340px;
  text-align: left;
  label {
    font-weight: 600;
  }
  .row {
    display: flex;
    gap: 8px;
  }
  .field {
    position: relative;
    flex: 1;
    min-width: 0;
    input {
      padding-right: 48px;
      font-variant-numeric: tabular-nums;
    }
    span {
      position: absolute;
      top: 0;
      right: 12px;
      line-height: 44px;
      color: var(--muted);
      pointer-events: none;
    }
  }
`;
