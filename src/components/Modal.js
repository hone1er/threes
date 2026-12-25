import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { MdClose } from 'react-icons/md';
import { ModalDialog } from '../styledComponents/ModalDiv';

/** A dialog. The browser handles focus, Escape and blocking the page behind it. */
export default function Modal({ title, onClose, wide = false, children }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (dialog.showModal && !dialog.open) dialog.showModal();
  }, []);

  function handleClick(event) {
    // Clicks on the dimmed page land on the dialog element itself
    if (event.target === ref.current) onClose();
  }

  function handleCancel(event) {
    event.preventDefault();
    onClose();
  }

  // React 16 has no onCancel for dialogs
  useEffect(() => {
    const dialog = ref.current;
    dialog.addEventListener('cancel', handleCancel);
    return () => dialog.removeEventListener('cancel', handleCancel);
  });

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <ModalDialog ref={ref} aria-label={title} onClick={handleClick} $wide={wide}>
      <div className='modal-content'>
        <div className='modal-header'>
          <h2>{title}</h2>
          <button type='button' className='close' onClick={onClose} aria-label='Close'>
            <MdClose />
          </button>
        </div>
        {children}
      </div>
    </ModalDialog>
  );
}
