# Solana dApp Store package

Everything needed to list Caja Mate on the [Solana dApp Store](https://docs.solanamobile.com/dapp-store/intro). Nothing
here has been published: that needs the publisher's keypair, KYC in the portal and about 0.2 SOL on mainnet.

| File                                                                                   | What it is                                                                                                             |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| [`config.yaml`](config.yaml)                                                           | Listing fields for the Publisher Portal form: name, descriptions (en-US and es-AR), links, media, testing instructions |
| [`media/icon-512.png`](media/icon-512.png)                                             | 512×512 opaque icon                                                                                                    |
| [`media/banner-1200x600.png`](media/banner-1200x600.png)                               | 1200×600 banner                                                                                                        |
| [`media/screenshots/`](media/screenshots)                                              | Four 1080×1920 (9:16) screenshots: Cobrar, ¡Cobrado!, Otro token, Cierre                                               |
| [`privacy-policy.md`](privacy-policy.md), [`terms-of-service.md`](terms-of-service.md) | Public pages the portal links to                                                                                       |
| [`release-notes.md`](release-notes.md)                                                 | "What's new" text per version                                                                                          |
| [`publish.sh`](publish.sh)                                                             | Checks the APK signature and ABIs, then publishes a version with `dapp-store` CLI 1.0.1                                |
| [`render-media.py`](render-media.py)                                                   | Regenerates the icon, banner and framed screenshots from `media/raw/` and the brand mark in `assets/images/brand/`     |

## Publishing checklist

1. Build a signed release APK with the permanent keystore: `scripts/build-release.sh` with the `CAJA_KEYSTORE*`
   variables set. The store rejects debug-signed APKs and needs `arm64-v8a`. Bump `expo.version` and add
   `expo.android.versionCode` in `app.json` for every release after the first.
2. In https://publish.solanamobile.com: create the publisher (KYC), connect a dedicated publisher wallet with about
   0.2 SOL, and add the dApp with the fields and media from `config.yaml`. The package name `com.cajamate.app` cannot
   change later. Replace the `TODO-before-submit` emails. Saving mints the App NFT.
3. Create an API key under Dashboard > Settings > API keys and publish:

   ```bash
   DAPP_STORE_API_KEY=... dapp-store/publish.sh dist/caja-mate.apk ~/.config/solana/publisher.json \
     "$(sed -n '/^## 0.2.0/,/^## /p' dapp-store/release-notes.md | grep '^- ' | sed 's/^- //')" caja-mate-0.2.0
   ```

4. Review takes a few business days; results arrive by email.

The privacy policy and terms links in `config.yaml` point at `main`, so they resolve once this folder is merged.
