import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import io from 'socket.io-client';
import { call, enterGame, hostGame } from '../contract';
import { describeError, GameError } from '../helperMessages';
import { storage } from '../storage';
import { useWallet } from './WalletProvider';
import Modal from './Modal';
import { Button } from '../styledComponents/Button';
import { PrimaryBtn } from '../styledComponents/PrimaryBtn';

export const GameContext = createContext();
export const useGame = () => useContext(GameContext);

// In development the page is served by React's own server on another port
const serverUrl =
  process.env.REACT_APP_SERVER_URL ||
  (process.env.NODE_ENV === 'production'
    ? window.location.origin
    : `http://${window.location.hostname}:8000`);

const sock = io(serverUrl);

/** Ask the server for something. Rejects with a GameError when it says no. */
function request(event, payload = {}) {
  if (!sock.connected) return Promise.reject(new GameError('offline'));
  return new Promise((resolve, reject) => {
    sock.timeout(45000).emit(event, payload, (timedOut, reply) => {
      if (timedOut) reject(new GameError('offline'));
      else if (!reply.ok) reject(new GameError(reply.reason));
      else resolve(reply);
    });
  });
}

const noop = () => {};

export function GameProvider({ children }) {
  const wallet = useWallet();
  const [online, setOnline] = useState(sock.connected);
  const [checked, setChecked] = useState(false); // have we looked for a saved session yet?
  const [player, setPlayer] = useState(null); // the address this browser is signed in as
  const [rooms, setRooms] = useState(null);
  const [room, setRoom] = useState(null);
  const [chat, setChat] = useState([]);
  const [tx, setTx] = useState(null); // the wallet step in progress
  const [notice, setNotice] = useState(null);
  const [question, setQuestion] = useState(null);
  const busy = useRef(false);
  const signedInAs = useRef(null);

  const signedIn = useCallback((address) => {
    signedInAs.current = address;
    setPlayer(address);
  }, []);

  useEffect(() => {
    const listeners = {
      connect: () => setOnline(true),
      disconnect: () => {
        signedInAs.current = null;
        setOnline(false);
      },
      rooms: setRooms,
      room: setRoom,
      chat: setChat,
      left: () => setRoom(null),
    };
    Object.entries(listeners).forEach(([event, fn]) => sock.on(event, fn));
    setOnline(sock.connected);
    return () => Object.entries(listeners).forEach(([event, fn]) => sock.off(event, fn));
  }, []);

  /** Sign in with the saved session for this address. Resolves to false if there is none. */
  const restore = useCallback(
    async (address) => {
      const token = address && storage.get(`session:${address}`);
      if (!token) return false;
      try {
        const reply = await request('login:resume', { token });
        signedIn(reply.address);
        setRoom(reply.room);
        return true;
      } catch (error) {
        if (error.code === 'signedOut') storage.remove(`session:${address}`);
        return false;
      }
    },
    [signedIn]
  );

  // Pick the session up again after a refresh, a dropped connection or an account change
  useEffect(() => {
    if (!online || !wallet.ready) return;
    const update = async () => {
      if (signedInAs.current !== wallet.address) {
        if (signedInAs.current) {
          signedIn(null);
          await request('logout').catch(noop);
        }
        if (!(await restore(wallet.address)) && !signedInAs.current) {
          setPlayer(null);
          setRoom(null);
        }
      }
      setChecked(true);
    };
    update();
  }, [online, wallet.address, wallet.ready, signedIn, restore]);

  /** Connect the wallet, move to Sepolia and sign in, skipping what is already done. */
  async function getReady() {
    setTx({ title: 'Connecting your wallet', stage: 'wallet' });
    const { address, contract } = await wallet.connect();
    if (signedInAs.current !== address && !(await restore(address))) {
      setTx({ title: 'Signing in. This is free and sends nothing', stage: 'wallet' });
      const { message } = await request('login:start');
      const signature = await contract.signer.signMessage(message);
      const reply = await request('login:finish', { signature });
      storage.set(`session:${address}`, reply.token);
      signedIn(reply.address);
    }
    return { address, contract };
  }

  /** Send a transaction and wait until it is mined. */
  async function send(title, makeTx, progress) {
    setTx({ title, stage: 'wallet', ...progress });
    const sent = await makeTx();
    setTx({ title, stage: 'mining', hash: sent.hash, ...progress });
    try {
      return await sent.wait();
    } catch (error) {
      // Sped up in the wallet: same transaction, new hash
      if (error.code === 'TRANSACTION_REPLACED' && !error.cancelled) return error.receipt;
      throw error;
    }
  }

  /** Run one wallet flow at a time. Resolves to true if it finished. */
  async function run(flow) {
    if (busy.current) return false;
    busy.current = true;
    setNotice(null);
    try {
      return (await flow()) !== false;
    } catch (error) {
      const text = describeError(error);
      if (text === describeError({})) console.error(error); // unexpected, so keep the details
      setNotice(text);
      return false;
    } finally {
      busy.current = false;
      setTx(null);
    }
  }

  const ask = (content) => new Promise((resolve) => setQuestion({ ...content, resolve }));
  const answer = (value) => {
    question.resolve(value);
    setQuestion(null);
  };

  const createRoom = ({ name, isPublic, password }) =>
    run(async () => {
      const { address, contract } = await getReady();
      await request('room:reserve', { name, isPublic, password });
      const roomId = await hostGame(contract, address, (makeTx, progress) =>
        send('Creating your game', makeTx, progress)
      );
      setTx({ title: 'Opening the room', stage: 'syncing' });
      const reply = await request('room:create', { name, isPublic, password, roomId });
      setRoom(reply.room);
      return true;
    });

  const joinRoom = ({ name, password }) =>
    run(async () => {
      const { address, contract } = await getReady();
      // Ask the server first, so nobody pays gas to be told the password is wrong
      const { roomId } = await request('room:check', { name, password });
      await enterGame(contract, address, roomId, (makeTx, progress) =>
        send('Joining the game', makeTx, progress)
      );
      setTx({ title: 'Opening the room', stage: 'syncing' });
      const reply = await request('room:join', { name, password });
      setRoom(reply.room);
      return true;
    });

  const resumeGame = (roomId) =>
    run(async () => {
      await getReady();
      setTx({ title: 'Opening the room', stage: 'syncing' });
      const reply = await request('room:resume', { roomId });
      setRoom(reply.room);
      return true;
    });

  /** Send a transaction for the current room and wait for everyone to see it. */
  const sendInRoom = (kind, title, makeTx, { sync = true } = {}) =>
    run(async () => {
      const { address, contract } = await wallet.connect();
      if (address !== signedInAs.current) throw new GameError('wrongWallet');
      request('game:pending', { kind }).catch(noop);
      try {
        const receipt = await send(title, () => makeTx(contract));
        if (sync) {
          setTx({ title, stage: 'syncing' });
          await request('game:sync', { block: receipt.blockNumber });
        }
      } finally {
        request('game:pending', { kind: null }).catch(noop);
      }
      return true;
    });

  const leaveRoom = async ({ onChain = false } = {}) => {
    if (onChain && room && room.phase === 'betting') {
      const ok = await sendInRoom('leave', 'Leaving the game', (contract) =>
        call(contract, 'leaveGame', [room.roomId])
      );
      if (!ok) return false;
    }
    await request('room:leave').catch(noop);
    setRoom(null);
    setChat([]);
    return true;
  };

  const placeBet = (wei) =>
    sendInRoom('bet', 'Placing your bet', (contract) =>
      call(contract, 'placeBet', [room.roomId], { value: wei })
    );

  const cancelBet = () =>
    sendInRoom('cancel', 'Cancelling your bet', (contract) =>
      call(contract, 'cancelBet', [room.roomId])
    );

  const kickPlayer = (targetAddress) =>
    sendInRoom('kick', 'Removing player', (contract) =>
      call(contract, 'kickPlayer', [room.roomId, targetAddress])
    );

  const payOut = () =>
    run(async () => {
      const { address, contract } = await wallet.connect();
      if (address !== signedInAs.current) throw new GameError('wrongWallet');
      let s = room && room.settlement;
      const nowSec = Math.floor(Date.now() / 1000);
      if (!s || s.deadline <= nowSec + 60) {
        setTx({ title: 'Preparing payout', stage: 'syncing' });
        const reply = await request('game:settlement');
        s = reply.settlement;
      }
      request('game:pending', { kind: 'payout' }).catch(noop);
      try {
        const receipt = await send('Paying out the pot', () =>
          call(contract, 'settleRound', [s.gameId, s.round, s.scores, s.deadline, s.signature])
        );
        setTx({ title: 'Paying out the pot', stage: 'syncing' });
        await request('game:sync', { block: receipt.blockNumber });
      } finally {
        request('game:pending', { kind: null }).catch(noop);
      }
      return true;
    });

  const claimTimeoutRefund = () =>
    sendInRoom('refund', 'Claiming timeout refund', (contract) =>
      call(contract, 'claimTimeoutRefund', [room.roomId])
    );

  const withdrawClaimable = () =>
    run(async () => {
      const { contract } = await wallet.connect();
      await send('Withdrawing your ETH', () => call(contract, 'withdraw'));
      return true;
    });

  const roll = async (keep) => {
    setNotice(null);
    try {
      await request('game:roll', { keep });
    } catch (error) {
      setNotice(describeError(error));
    }
  };

  const sendMessage = async (message) => {
    try {
      await request('chat:send', message);
      return true;
    } catch (error) {
      setNotice(describeError(error));
      return false;
    }
  };

  const connectWallet = () =>
    run(() => {
      setTx({ title: 'Connecting your wallet', stage: 'wallet' });
      return wallet.connect();
    });

  return (
    <GameContext.Provider
      value={{
        online,
        checked,
        player,
        rooms,
        room,
        chat,
        tx,
        notice,
        setNotice,
        ask,
        connectWallet,
        createRoom,
        joinRoom,
        resumeGame,
        leaveRoom,
        placeBet,
        cancelBet,
        kickPlayer,
        payOut,
        claimTimeoutRefund,
        withdrawClaimable,
        roll,
        sendMessage,
      }}
    >
      {children}
      {question && (
        <Modal title={question.title} onClose={() => answer(false)}>
          <p>{question.body}</p>
          <div className='modal-actions'>
            <PrimaryBtn onClick={() => answer(false)}>{question.no}</PrimaryBtn>
            <Button onClick={() => answer(true)}>{question.yes}</Button>
          </div>
        </Modal>
      )}
    </GameContext.Provider>
  );
}
