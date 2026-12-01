import { formatEther } from "ethers";

/** Wei (as a string, since uint256 doesn't fit in a JS number) -> a short ETH string for display. */
export function formatEth(wei: string): string {
  const eth = Number(formatEther(wei));
  return eth.toFixed(eth < 0.001 ? 6 : 4).replace(/\.?0+$/, "") || "0";
}
