# A relayer-sponsored USDT payment with Permit2 on TRON Nile

The owner sends **1 Nile test USDT** to a recipient. A third wallet sponsors the payment by submitting the redemption transaction and covering its resource costs. The CLI plays all three roles locally.

| Role | What it does | What it supplies |
| --- | --- | --- |
| Owner | Approves Permit2 if needed, then signs a ten-minute permit off-chain | 1 test USDT and resources for any approval |
| Relayer | Acts as the authorized spender and submits the redemption | Energy, Bandwidth, or Nile TRX to cover redemption |
| Recipient | Receives the USDT | Public address only |

## Testing

Use Node 24.23.0 (`nvm install` reads the included `.nvmrc`). From this directory, run

```sh
npm ci
npm run check
npm test
```

`npm run check` should exit without TypeScript errors. The offline tests should report zero failures. They check the signing domain, verify that the relayer is the signed spender while the calldata pays the recipient, and match the expected USDT transfer in a sample receipt.

### Run the keyless Nile preview

```sh
npm run demo
```

The preview generates three temporary addresses, checks the live contract’s signing domain, and signs a one-USDT permit naming the relayer as spender. It asks Nile to simulate a redemption for **zero** USDT. This exercises the deployed contract’s signature check with empty wallets and leaves chain state untouched. Expect the last line to begin with `Preview passed`.

### Optional funded test on Nile

1. Prepare three distinct Nile addresses. Fund the owner with at least 1 test USDT and enough Nile TRX or resources for any required approval. Fund the relayer with Nile TRX or resources for redemption. Only the recipient’s public address is needed. [Nile faucet](https://nileex.io/join/getJoinPage)
2. For a new setup, run `cp .env.example .env`. For an existing setup, edit your current `.env`. Set `OWNER_PRIVATE_KEY` and `RELAYER_PRIVATE_KEY` to the respective disposable wallet keys, and `RECIPIENT_ADDRESS` to the third wallet’s Base58 address. If you used the earlier two-wallet demo, you can keep the previous recipient by entering its public address here and adding a new relayer key. The CLI no longer reads `SPENDER_PRIVATE_KEY`.
3. Run `npm run pay`. Each successful run makes a **new** one-USDT payment.
4. Look for `Paid 1 test USDT. Nonce consumed.` Open the printed payment link on Nile TRONSCAN. The transaction sender should be the relayer, and the USDT transfer should show exactly one token moving from the owner to the recipient.

The command reads the owner’s TRC-20 allowance for Permit2. It reuses a sufficient allowance or approves exactly one USDT. If it finds a smaller positive allowance, it resets that allowance to zero first. The new signature names the token, amount cap, spender, nonce, and deadline. The signature authorizes the relayer to choose the recipient at redemption. This example trusts the relayer to use `RECIPIENT_ADDRESS`.

Before broadcasting the payment, the command simulates it for the full amount. It prints a Nile explorer link for each transaction, waits for confirmation, and checks both the token’s `Transfer` event and Permit2’s consumed nonce. The payment receipt shows the relayer’s transaction fee in TRX and total Energy consumed. Available resources can cover the fee even when the receipt shows zero TRX burned. On Nile TRONSCAN, compare the transaction sender (relayer) with the USDT transfer (owner to recipient). Each submitted transaction has a 100 TRX energy fee limit. If confirmation is interrupted, check the printed link before running again.

## Read the code

- [src/permit.ts](src/permit.ts) defines the signing domain, message fields, and single-token calldata. TRON Base58 addresses become 20-byte addresses for Solidity encoding.
- [src/demo.ts](src/demo.ts) runs the approval, owner signature, and relayer-sponsored redemption.
- [Article draft for X](article-for-x.txt) is plain text, ready to paste into the editor.

| Nile contract | Address | Source |
| --- | --- | --- |
| SUN Permit2 | `TYQuuhGbEMxF7nZxUHV3uHJxAVVAegNU9h` | [SUN deployment list](https://docs.sun.io/protocols/sunswap-v4/reference/contract/) |
| Faucet USDT | `TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf` | [Nile faucet](https://nileex.io/join/getJoinPage) |

For the fields the contract hashes and the checks it performs during redemption, see SUN’s [PermitHash](https://github.com/sun-protocol/sunswap-permit2/blob/HEAD/contracts/libraries/PermitHash.sol) and [SignatureTransfer](https://github.com/sun-protocol/sunswap-permit2/blob/HEAD/contracts/SignatureTransfer.sol).
