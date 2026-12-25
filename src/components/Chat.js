import React, { useEffect, useRef, useState } from 'react';
import { MdClose, MdSend } from 'react-icons/md';
import GiphyModal from './GiphyModal';
import { playSound } from './Sound';
import { ChatDiv } from '../styledComponents/ChatDiv';
import { PrimaryBtn } from '../styledComponents/PrimaryBtn';
import { ColorDot } from '../styledComponents/ColorDot';
import { shortAddress } from '../format';

function Gif({ gif }) {
  if (!gif || !/^[A-Za-z0-9]+$/.test(gif.id)) return null;
  return (
    <div className='gif'>
      <iframe
        title={gif.title || 'GIF'}
        src={`https://giphy.com/embed/${gif.id}`}
        sandbox='allow-scripts allow-same-origin'
        referrerPolicy='no-referrer'
        loading='lazy'
        frameBorder='0'
      />
      <a href={`https://giphy.com/gifs/${gif.id}`} target='_blank' rel='noopener noreferrer'>
        via GIPHY
      </a>
    </div>
  );
}

export default function Chat({ chat, player, onSend }) {
  const [text, setText] = useState('');
  const [gif, setGif] = useState(null);
  const list = useRef(null);
  const atBottom = useRef(true);
  const lastSeen = useRef(chat.length ? chat[chat.length - 1].id : 0);

  // Follow new messages, but do not pull someone away from older ones
  useEffect(() => {
    if (atBottom.current) list.current.scrollTop = list.current.scrollHeight;
    const latest = chat[chat.length - 1];
    if (!latest || latest.id <= lastSeen.current) return;
    lastSeen.current = latest.id;
    if (latest.from && latest.from !== player) playSound('message');
  }, [chat, player]);

  function handleScroll() {
    const { scrollTop, scrollHeight, clientHeight } = list.current;
    atBottom.current = scrollHeight - scrollTop - clientHeight < 40;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!text.trim() && !gif) return;
    atBottom.current = true;
    if (await onSend({ text, gif })) {
      setText('');
      setGif(null);
    }
  }

  const nameOf = (address) => (address === player ? 'You' : shortAddress(address));

  return (
    <ChatDiv className='chat-area' aria-labelledby='chat-heading'>
      <h2 id='chat-heading'>Chat</h2>
      <ul ref={list} onScroll={handleScroll} aria-live='polite'>
        {chat.map((message, i) => {
          if (!message.from) {
            return (
              <li key={message.id} className='event'>
                {nameOf(message.about)} {message.text}
              </li>
            );
          }
          const isMine = message.from === player;
          const isFirst = i === 0 || chat[i - 1].from !== message.from;
          return (
            <li key={message.id} className={isMine ? 'mine' : 'theirs'}>
              {isFirst && !isMine && (
                <p className='from'>
                  <ColorDot $address={message.from} /> {nameOf(message.from)}
                </p>
              )}
              {message.text && <p className='bubble'>{message.text}</p>}
              {message.gif && <Gif gif={message.gif} />}
            </li>
          );
        })}
      </ul>
      {gif && (
        <div className='preview'>
          <Gif gif={gif} />
          <button type='button' onClick={() => setGif(null)} aria-label='Remove GIF'>
            <MdClose />
          </button>
        </div>
      )}
      <form onSubmit={handleSubmit}>
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label='Message'
          placeholder='Say something'
          maxLength={500}
          autoComplete='off'
        />
        <GiphyModal setGif={setGif} />
        <PrimaryBtn type='submit' disabled={!text.trim() && !gif} aria-label='Send'>
          <MdSend />
        </PrimaryBtn>
      </form>
    </ChatDiv>
  );
}
