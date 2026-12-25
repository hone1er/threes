import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ethers } from 'ethers';
import { abi, CHAIN_ID, contractAddress, ETHERSCAN, isContractConfigured } from '../constants';
import { GameError } from '../helperMessages';
import { storage } from '../storage';

const WalletContext = createContext();
export const useWallet = () => useContext(WalletContext);

const { getAddress, hexValue } = ethers.utils;

function openContract(address) {
  if (!isContractConfigured) return null;
  const provider = new ethers.providers.Web3Provider(window.ethereum, 'any');
  provider.pollingInterval = 1500; // only polls while waiting for a transaction
  return new ethers.Contract(contractAddress, abi, provider.getSigner(address));
}

async function switchToSepolia(ethereum) {
  const chainId = hexValue(CHAIN_ID);
  try {
    await ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] });
  } catch (error) {
    if (error.code !== 4902) throw error; // 4902: the wallet does not know this network
    await ethereum.request({
      method: 'wallet_addEthereumChain',
      params: [
        {
          chainId,
          chainName: 'Sepolia',
          nativeCurrency: { name: 'Sepolia ETH', symbol: 'ETH', decimals: 18 },
          rpcUrls: ['https://ethereum-sepolia-rpc.publicnode.com'],
          blockExplorerUrls: [ETHERSCAN],
        },
      ],
    });
  }
}

export function WalletProvider({ children }) {
  const [address, setAddress] = useState(null);
  const [chainId, setChainId] = useState(null);
  const [balance, setBalance] = useState(null);
  // False until we know whether the wallet is already connected
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const { ethereum } = window;
    if (!ethereum) {
      setReady(true);
      return undefined;
    }
    const onAccounts = ([account]) => {
      if (!storage.get('forgotten')) setAddress(account ? getAddress(account) : null);
    };
    const onChain = (id) => setChainId(Number(id));

    Promise.all([
      ethereum.request({ method: 'eth_accounts' }),
      ethereum.request({ method: 'eth_chainId' }),
    ])
      .then(([accounts, id]) => {
        onAccounts(accounts);
        onChain(id);
      })
      .catch(() => {})
      .then(() => setReady(true));

    ethereum.on('accountsChanged', onAccounts);
    ethereum.on('chainChanged', onChain);
    return () => {
      ethereum.removeListener('accountsChanged', onAccounts);
      ethereum.removeListener('chainChanged', onChain);
    };
  }, []);

  useEffect(() => {
    setBalance(null);
    if (!address || chainId !== CHAIN_ID || !window.ethereum) return undefined;
    let stale = false;
    const provider = new ethers.providers.Web3Provider(window.ethereum, 'any');
    provider
      .getBalance(address)
      .then((wei) => !stale && setBalance(wei.toString()))
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [address, chainId]);

  /** Connect and move to Sepolia. Does not prompt when both are already done. */
  const connect = useCallback(async () => {
    const { ethereum } = window;
    if (!ethereum) throw new GameError('noWallet');
    if (!isContractConfigured) throw new GameError('contractNotDeployed');
    const [account] = await ethereum.request({ method: 'eth_requestAccounts' });
    storage.remove('forgotten');
    const id = await ethereum.request({ method: 'eth_chainId' });
    if (Number(id) !== CHAIN_ID) await switchToSepolia(ethereum);
    const connected = getAddress(account);
    setAddress(connected);
    setChainId(CHAIN_ID);
    return { address: connected, contract: openContract(connected) };
  }, []);

  // Wallets have no real "disconnect", so remember not to reconnect by ourselves
  const disconnect = useCallback(() => {
    storage.set('forgotten', '1');
    setAddress(null);
    setBalance(null);
  }, []);

  const value = useMemo(() => {
    const onSepolia = chainId === CHAIN_ID;
    return {
      address,
      balance,
      ready,
      onSepolia,
      contract: address && onSepolia ? openContract(address) : null,
      connect,
      disconnect,
    };
  }, [address, balance, chainId, ready, connect, disconnect]);

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}
