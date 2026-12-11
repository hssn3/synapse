'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '.env') });
if (!process.env.BASE_PATH) process.env.BASE_PATH = '/synapse';
module.exports = require('./src/app');
