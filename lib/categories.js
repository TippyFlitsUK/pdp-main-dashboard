// Endorsement/approval categories — manually maintained business decision
// Everything else about providers is discovered dynamically from data sources

const ENDORSED = {
  mainnet: [1, 5, 7],       // ezpdpz-main, Mongo2Stor Mainnet, infrafolio-mainnet-pdp
  calibration: [2, 9, 5, 4], // ezpdpz-calib2, ezpdpz-calib, Mongo2Stor, infrafolio-calib
}

const APPROVED = {
  mainnet: [],
  calibration: [],
}

const PENDING = {
  mainnet: [14, 6, 9, 2],     // pdp-superusey, Axiaoming_ZHU, ruka-main, beck-main
  calibration: [13, 6, 16, 21], // Axiaoming, beck-calib, ruka, rumcajs-forest-pdp
}

function categorize(providerId, network) {
  if (ENDORSED[network] && ENDORSED[network].includes(providerId)) return "Endorsed"
  if (APPROVED[network] && APPROVED[network].includes(providerId)) return "Approved"
  if (PENDING[network] && PENDING[network].includes(providerId)) return "Pending"
  return "Other"
}

module.exports = { categorize, ENDORSED, APPROVED, PENDING }
