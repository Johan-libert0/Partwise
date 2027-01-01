# Version 2 on the real Robinhood Chain

Deployed 31 December 2026 with the owner's confirmation. Fees: 0.000215 ETH ($0.34). Not audited. Checked afterwards by reading the network directly.

| Contract | Address |
|---|---|
| Hub (holds all deposits) | [0xdF24d7192F3cDa9932b537b7Ae96001bB5F10122](https://robinhoodchain.blockscout.com/address/0xdF24d7192F3cDa9932b537b7Ae96001bB5F10122) |
| Zap (dollar trading) | [0x365A8Bc687dBCc3D53D77c90F2B06d4451C4eaca](https://robinhoodchain.blockscout.com/address/0x365A8Bc687dBCc3D53D77c90F2B06d4451C4eaca) |
| Contest | [0xf630ec7750BF3e4b349fD35c91275E978eC74C9b](https://robinhoodchain.blockscout.com/address/0xf630ec7750BF3e4b349fD35c91275E978eC74C9b) |

Owner of all three: `0xF060e6f9beb38d71af9e5FE6812091088CBD030E`. Limits: $10 per wallet, $200 in total. Fee 0.5%. Nine tokens. No market was opened that day.

**Careful:** the same temporary wallet deployed both versions, so some addresses exist on both networks with a different meaning. `0x365A8Bc687dBCc3D53D77c90F2B06d4451C4eaca` is Version 2's Zap here, but Version 1's Hub on the test network. Always check the network as well.

## Transactions
- deploy Hub: [0xe84d1552d1…](https://robinhoodchain.blockscout.com/tx/0xe84d1552d16f1998c4219d39a0add195fb332833e398cd01649b136b4bf85268)
- deploy Zap: [0x6849c9366b…](https://robinhoodchain.blockscout.com/tx/0x6849c9366bed2788ba9f656c61b4d5a250b4de8ca8301b4643e645fbab8e64c0)
- deploy Contest: [0x710f196a1e…](https://robinhoodchain.blockscout.com/tx/0x710f196a1e7326bc1df245071b5d98b4845e2b573fe84a423c562be63abc0209)
- Hub.setTrusted: [0xe9766d2345…](https://robinhoodchain.blockscout.com/tx/0xe9766d23454ea3574b7a2e804f8adf12cb14d17497a9bbf8c17c463de48843c5)
- Hub.setGuardian: [0xbab95ef7d0…](https://robinhoodchain.blockscout.com/tx/0xbab95ef7d0c3fde897c4c1755d4041845213a3270582569417dc729b860e4d5f)
- Hub.listAsset: [0xa58f2d59dd…](https://robinhoodchain.blockscout.com/tx/0xa58f2d59dd756450a77357b5cdeee44ae30d2ef54096d9e7237dd89a515bacc7)
- Hub.listAsset: [0xccf21d8f61…](https://robinhoodchain.blockscout.com/tx/0xccf21d8f61e8c2f0db30403a6dfce58b9cbb1298c65edd8db8e342e16c07d6c3)
- Hub.listAsset: [0x0b601361fe…](https://robinhoodchain.blockscout.com/tx/0x0b601361fecbf7f45d0443a3a19844f7169ed9acdcdb6ca235df677886149144)
- Hub.listAsset: [0x372ce3c0f1…](https://robinhoodchain.blockscout.com/tx/0x372ce3c0f17ee91f11a464cde08240271c2ee51f7539a2d91f650bee1ad09d23)
- Hub.listAsset: [0x7ea9e111ca…](https://robinhoodchain.blockscout.com/tx/0x7ea9e111caf1ec853360f87a48fb4e9798f6193c1535fc3e7765363dc1fcbf08)
- Hub.listAsset: [0x0a8d87a816…](https://robinhoodchain.blockscout.com/tx/0x0a8d87a816092bb54c1f612c4fb14d97da245ae32a738a75492d9ba3ee365bc2)
- Hub.listAsset: [0x01e6ba8458…](https://robinhoodchain.blockscout.com/tx/0x01e6ba845832987a5b9a577ffe7be280cdf71a540408efe761ac5cae7970da3c)
- Hub.listAsset: [0x90ac7d3526…](https://robinhoodchain.blockscout.com/tx/0x90ac7d35263462fc74b999c2c5e9b69690564a9832663e7c2c60440059c74407)
- Hub.listAsset: [0x94a0c25148…](https://robinhoodchain.blockscout.com/tx/0x94a0c251489146ccdebe1582317152a0ba29c3c437a07b03ed078ed7177beb60)
- Zap.setExchange: [0xf39106fd7f…](https://robinhoodchain.blockscout.com/tx/0xf39106fd7f0b1b80c81b6888a46323ea01be7631885f0bfe41e40cb82cf1892f)
- fee money for the safety key: [0x601c2f8628…](https://robinhoodchain.blockscout.com/tx/0x601c2f86286993e455e4ef385819cd4201fa05aec9bc28f7d74a2c92d4c8043d)
- Hub.transferOwnership: [0x8793be2cc5…](https://robinhoodchain.blockscout.com/tx/0x8793be2cc595fdd99842cb787398c3b0902ec97981d0c2367bd316e9e4e030a5)
- Zap.transferOwnership: [0x7c6e40dc45…](https://robinhoodchain.blockscout.com/tx/0x7c6e40dc45dc8494bccda4419473b39bb7572db18213e3039281b34f56ea0d48)
- Contest.transferOwnership: [0xb537054d7b…](https://robinhoodchain.blockscout.com/tx/0xb537054d7b997da84c7abfc4b9f769cc3a5b12d507a0b9f6b97ae748bfa9cc02)
- return the unused ETH to the owner: [0x09e6280737…](https://robinhoodchain.blockscout.com/tx/0x09e6280737632cea1bcd00db2563a5609bb801be2d036ab3553d89110c0d50d0)

## First market
1 January 2027, by the owner's own wallet: "Ethereum by use", market 0, opened with 0.0031 ETH. Read back from the network afterwards: nothing on hold, and everything fully backed.

- [Open the market](https://robinhoodchain.blockscout.com/tx/0x8861c8f78536a9b431e99e5a17119a25c823dc2672faba21afb1aebab01f5860)
- [Split 0.0003 ETH](https://robinhoodchain.blockscout.com/tx/0x1d6b3b4f2ac04ecbd225973e9b00abf34af2c1f0a3b55ffe7369c5ebd1f62a45)
- [Join and withdraw it](https://robinhoodchain.blockscout.com/tx/0xa34d65bb8b6a7a48e6464114ffb4ceea35af249b323d7a8c625100852798e12b)
- [Buy a part with 0.00016 ETH](https://robinhoodchain.blockscout.com/tx/0x27f617dbca9deb2771da1cc02f92d7d0facc1cfc1c248b63aa3ab88c1d861d8b)
- [Sell it again](https://robinhoodchain.blockscout.com/tx/0xa0f4c051306edfeac507bdd6e7e3ab6e341a138278027aa450afdafe12653eb2)
