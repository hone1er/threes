import React, { Suspense, lazy, useState } from 'react';
import Modal from './Modal';
import { Button } from '../styledComponents/Button';

// Only downloaded when someone opens the picker
const ReactGiphySearchbox = lazy(() => import('react-giphy-searchbox'));

export default function GiphyModal({ setGif }) {
  const [open, setOpen] = useState(false);

  function handleSelect({ id, title }) {
    setGif({ id, title });
    setOpen(false);
  }

  return (
    <>
      <Button type='button' onClick={() => setOpen(true)}>
        GIF
      </Button>
      {open && (
        <Modal title='Pick a GIF' onClose={() => setOpen(false)} wide>
          <Suspense fallback={<p>Loading GIFs…</p>}>
            <ReactGiphySearchbox
              apiKey='Is2BWZVtVFQshcll1slyZ1MUeLkBhKlJ' // Required: get your on https://developers.giphy.com
              onSelect={handleSelect}
              masonryConfig={[
                { columns: 2, imageWidth: 130, gutter: 8 },
                { mq: '700px', columns: 3, imageWidth: 180, gutter: 10 },
              ]}
              rating='r'
            />
          </Suspense>
        </Modal>
      )}
    </>
  );
}
