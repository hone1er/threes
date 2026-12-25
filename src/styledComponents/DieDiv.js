import styled from "styled-components";

export const DieDiv = styled.button`
  flex: 0 1 108px;
  min-width: 0;
  padding: 0;
  border-radius: 16px;
  color: var(--ink);
  transition: transform 0.15s;

  svg {
    display: block;
    width: 100%;
  }
  rect {
    fill: var(--paper);
    stroke: var(--ink);
    stroke-width: 6;
  }
  circle {
    fill: var(--ink);
  }
  .caption {
    display: block;
    height: 1.5rem;
    margin-top: 6px;
    font-size: 0.95rem;
    font-weight: 600;
    text-align: center;
  }

  &.live svg {
    animation: tumble 0.5s cubic-bezier(0.2, 0.8, 0.3, 1);
  }
  &.live:nth-child(even) svg {
    animation-name: tumble-back;
  }
  &.live:not(:disabled):hover {
    transform: translateY(-4px);
  }
  &.selected {
    transform: translateY(-8px);
    rect {
      fill: var(--lime);
    }
  }
  &.kept {
    rect {
      fill: var(--shade);
      stroke: #aaa69c;
    }
    circle {
      fill: #8a867d;
    }
    .caption {
      color: var(--muted);
      font-weight: 400;
    }
  }
  &.blank rect {
    stroke-dasharray: 10 9;
    fill: transparent;
  }
  &:disabled {
    cursor: default;
  }

  @keyframes tumble {
    from {
      transform: translateY(-30px) rotate(-360deg);
    }
  }
  @keyframes tumble-back {
    from {
      transform: translateY(-46px) rotate(300deg);
    }
  }
`;
