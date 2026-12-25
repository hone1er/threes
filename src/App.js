import './App.css';
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Chat from './components/Chat';
import Dice from './components/Dice';
import Rules from './components/Rules';
import InviteButton from './components/InviteButton';
import Logout from './components/Logout';
import Winner from './components/Winner';
import RollDice from './components/RollDice';
import SoundToggle, { playSound } from './components/Sound';
import { Notice } from './components/Status';
import { ScoreBoard } from './components/ScoreBoard';
import { useGame } from './components/GameProvider';
import { useWallet } from './components/WalletProvider';
import { PrimaryBtn } from './styledComponents/PrimaryBtn';
import { TableDiv } from './styledComponents/TableDiv';
import { listNames, pointsFor, shortAddress } from './format';
import logo from './styledComponents/images/threesMain.jpg';

/** One line that says what is happening, or what the player should do. */
function headline(room, player) {
  const { phase, players, current, hand } = room;
  if (phase === 'betting') {
    const me = players.find(({ address }) => address === player);
    if (me.bet === '0') {
      return players.length === 1 ? 'Invite someone to play' : 'Place your bet';
    }
    if (players.length === 1) return 'Waiting for a friend to join and match your bet';
    const waiting = players.filter(({ bet }) => bet === '0').map(({ address }) => shortAddress(address));
    return `Waiting for a bet from ${listNames(waiting)}`;
  }
  if (phase === 'playing') {
    if (current === player) return hand.rolls === 0 ? 'Your turn' : 'Which dice will you keep?';
    const seat = players.find(({ address }) => address === current);
    return seat && seat.connected
      ? `${shortAddress(current)} is rolling`
      : `Waiting for ${shortAddress(current)} to come back`;
  }
  return null; // Winner takes over in payout
}

function Table({ room, player }) {
  const [selected, setSelected] = useState([]);
  const { hand, current } = room;
  const rolls = hand ? hand.rolls : 0;
  const isMyTurn = current === player;
  const last = useRef({ current, rolls });

  // A new roll or a new player: clear the picks and play the dice sound
  useEffect(() => {
    setSelected([]);
    const isNewRoll = rolls > 0 && (rolls !== last.current.rolls || current !== last.current.current);
    if (isNewRoll) playSound('dice');
    last.current = { current, rolls };
  }, [current, rolls]);

  useEffect(() => {
    document.title = isMyTurn ? 'Your turn | Threes' : 'Threes';
    return () => {
      document.title = 'Threes';
    };
  }, [isMyTurn]);

  function handleToggle(index) {
    playSound('keep');
    setSelected((picks) =>
      picks.includes(index) ? picks.filter((pick) => pick !== index) : [...picks, index]
    );
  }

  const title = headline(room, player);
  // Counts the picked dice right away, so you can see what they cost
  const total = hand && selected.reduce((sum, i) => sum + pointsFor(hand.dice[i]), hand.score);
  return (
    <TableDiv className='table-area' aria-label='Table'>
      <Winner room={room} player={player} />
      <div aria-live='polite'>{title && <h1>{title}</h1>}</div>
      {hand && (
        <>
          <Dice hand={hand} selected={selected} onToggle={handleToggle} isMyTurn={isMyTurn} />
          <p className='turn-score'>
            {isMyTurn ? 'Your score' : 'Score'} this round: <strong>{total}</strong>
          </p>
        </>
      )}
      <RollDice selected={selected} total={total} />
      {room.chainDown && <p className='warning'>Sepolia is not responding. Trying again.</p>}
    </TableDiv>
  );
}

/** Shown on /game when there is no room to show. */
function NoRoom() {
  const { checked, online, connectWallet } = useGame();
  const { address } = useWallet();
  let text = 'Finding your room…';
  if (!online) text = 'Connecting to the game…';
  else if (checked) {
    text = address
      ? `${shortAddress(address)} is not in a room. You can resume an interrupted game from the lobby. If you joined with another account, switch to it in your wallet.`
      : 'Connect the wallet you joined with to get back to your room.';
  }
  return (
    <div className='no-room'>
      <img src={logo} alt='Threes' />
      <Notice />
      <p>{text}</p>
      {checked && online && (
        <div className='buttons'>
          {!address && <PrimaryBtn onClick={connectWallet}>Connect wallet</PrimaryBtn>}
          <Link to='/'>Go to the lobby</Link>
        </div>
      )}
    </div>
  );
}

function App() {
  const { room, player, chat, sendMessage } = useGame();
  if (!room || !player || !room.players.some(({ address }) => address === player)) return <NoRoom />;

  return (
    <div className='App'>
      <header className='header-area'>
        <img src={logo} alt='Threes' />
        <div className='room-name'>
          <p title={room.name}>{room.name}</p>
          <span>
            Round {room.round}
            {!room.isPublic && ', private'}
          </span>
        </div>
        <div className='buttons'>
          <InviteButton name={room.name} />
          <Rules />
          <SoundToggle />
          <Logout />
        </div>
      </header>
      <div className='notice-area'>
        <Notice />
      </div>
      <Table room={room} player={player} />
      <ScoreBoard room={room} player={player} />
      <Chat chat={chat} player={player} onSend={sendMessage} />
    </div>
  );
}

export default App;
