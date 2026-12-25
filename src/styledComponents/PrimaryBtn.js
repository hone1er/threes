import styled from "styled-components";
import { Button } from "./Button";

/** The one main action on a screen. */
export const PrimaryBtn = styled(Button)`
  background: var(--ink);
  color: var(--lime);
  &:hover:not(:disabled) {
    background: #000;
  }
`;
