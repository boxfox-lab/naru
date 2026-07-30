import "@/styles/globals.css";
import type {AppProps} from "next/app";
import Head from "next/head";
import {AppProvider} from "@/lib/demo/store";

const TITLE = "Naru — 국경을 넘는 인플루언서 거래의 이행 보증 레이어";
const DESC =
  "한국 브랜드와 해외 인플루언서의 직거래에서, 자금을 온체인에 예치하고 성과 조건이 충족될 때만 자동 지급되도록 보증합니다. GIWA 위에서 동작합니다.";

export default function App({Component, pageProps}: AppProps) {
  return (
    <AppProvider>
      <Head>
        <title>{TITLE}</title>
        <meta name="description" content={DESC} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta property="og:title" content={TITLE} />
        <meta property="og:description" content={DESC} />
        <meta property="og:type" content="website" />
        <link rel="icon" href="/favicon.ico" />
      </Head>
      <Component {...pageProps} />
    </AppProvider>
  );
}
