import network from "../../../deployments/testnet.json" with { type: "json" };

/** Where everything is on testnet: the contracts, the server to ask, the Google app and the explorer. */
export { network };

export const txUrl = (hash: string) => `${network.explorer}/tx/${hash}`;
export const contractUrl = (id: string) => `${network.explorer}/contract/${id}`;
