import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("LostAndFoundModule", (m) => ({
  lostAndFound: m.contract("LostAndFound"),
}));
