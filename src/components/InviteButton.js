import React, { useEffect, useState } from 'react';
import { Button } from '../styledComponents/Button';
import { PrimaryBtn } from '../styledComponents/PrimaryBtn';

/** Copies a link that opens the lobby with this room on top. */
export default function InviteButton({ name, main = false }) {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/?room=${encodeURIComponent(name)}`;

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function handleClick() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch (error) {
      window.prompt('Copy this link to invite someone:', link);
    }
  }

  const Styled = main ? PrimaryBtn : Button;
  const label = main ? 'Copy invite link' : 'Copy link';
  return <Styled onClick={handleClick}>{copied ? 'Copied' : label}</Styled>;
}
