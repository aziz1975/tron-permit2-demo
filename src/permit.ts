import { randomBytes } from 'node:crypto';
import { Interface, TypedDataEncoder } from 'ethers';
import { TronWeb } from 'tronweb';

export const NILE = 'https://nile.trongrid.io';
export const PERMIT2 = 'TYQuuhGbEMxF7nZxUHV3uHJxAVVAegNU9h';
export const USDT = 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf';

// Typed data and Solidity calldata use the 20-byte address, without TRON's 41 prefix.
export function evmAddress(base58: string) {
  return '0x' + TronWeb.address.toHex(base58).slice(2);
}

export const domain = { name: 'Permit2', chainId: 0xcd8690dc, verifyingContract: evmAddress(PERMIT2) };
export const types = {
  TokenPermissions: [{ name: 'token', type: 'address' }, { name: 'amount', type: 'uint256' }],
  PermitTransferFrom: [
    { name: 'permitted', type: 'TokenPermissions' },
    { name: 'spender', type: 'address' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
  ],
};

export const paymentAbi = new Interface([
  'function permitTransferFrom(((address token,uint256 amount) permitted,uint256 nonce,uint256 deadline) permit,(address to,uint256 requestedAmount) transferDetails,address owner,bytes signature)',
]);

export function makePermit(spender: string, amount: bigint) {
  return {
    permitted: { token: evmAddress(USDT), amount },
    spender,
    nonce: BigInt('0x' + randomBytes(32).toString('hex')),
    deadline: Math.floor(Date.now() / 1000) + 600,
  };
}

export function paymentData(permit: ReturnType<typeof makePermit>, owner: string, recipient: string, signature: string, amount: bigint) {
  // Permit2 checks the relayer as msg.sender. The trusted relayer supplies the recipient.
  return paymentAbi.encodeFunctionData('permitTransferFrom', [
    permit, { to: recipient, requestedAmount: amount }, owner, signature,
  ]);
}

export function checkDomain(separator: string) {
  if (TypedDataEncoder.hashDomain(domain) !== separator.toLowerCase()) {
    throw new Error('Signing domain differs from the Nile Permit2 contract.');
  }
}

const transfers = new Interface(['event Transfer(address indexed from,address indexed to,uint256 value)']);

export function hasPayment(logs: { address: string; topics: string[]; data: string }[], owner: string, recipient: string, amount: bigint) {
  const topics = transfers.encodeFilterTopics('Transfer', [owner, recipient]).map(String);
  return logs.some(log =>
    log.address.toLowerCase() === evmAddress(USDT).slice(2) &&
    log.topics.length === topics.length &&
    topics.every((topic, index) => topic.slice(2) === log.topics[index].toLowerCase()) &&
    log.data.length === 64 && BigInt('0x' + log.data) === amount
  );
}
