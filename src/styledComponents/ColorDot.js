import styled from "styled-components";

/** A color made from the address, so players are easier to tell apart. */
const hue = (address) => parseInt(address.slice(2, 8), 16) % 360;

export const ColorDot = styled.span.attrs(({ $address }) => ({
  "aria-hidden": true,
  style: { background: `hsl(${hue($address)}, 65%, 60%)` },
}))`
  display: inline-block;
  flex-shrink: 0;
  width: 12px;
  height: 12px;
  border: 2px solid var(--ink);
  border-radius: 50%;
`;
