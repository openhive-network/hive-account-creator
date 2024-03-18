const crypto = require('crypto');
const dhive = require('@hiveio/dhive');
const dotenv = require('dotenv').config();
const express = require('express');
const path = require('path');
const sqlite3 = require('sqlite3');

if (dotenv.error) throw dotenv.error;

const TEST_MODE = process.env.TEST_MODE === 'true';
const HIVE_OPS = [];
const NUM_TOKENS = process.env.NUM_TOKENS;
const client = new dhive.Client(['https://api.hive.blog', 'https://api.openhive.network']);
const db = new sqlite3.Database('./db/hive-blue-onboarding.db');
const creator = process.env.CREATOR;
const creatorKey = dhive.PrivateKey.fromString(process.env.CREATOR_KEY);

async function sendOps() {
  if (TEST_MODE) {
    console.log(JSON.stringify(HIVE_OPS, null, 4));
  } else {
    await client.broadcast
      .sendOperations(HIVE_OPS, creatorKey)
      .catch((err) => console.log(err));
  }
  HIVE_OPS.length = 0;
}

// https://github.com/hive-engine/hivesmartcontracts/blob/ec74569f2545481b139e595a9206b757195a3b09/libs/SmartContracts.js#L679
function isValidAccountName(value) {
  let errorMsg = '';
  if (!value) {
    errorMsg = 'Account name should not be empty.';
    return { result: false, errorMsg };
  }

  if (typeof value !== 'string') {
    errorMsg = 'Account name should be a string.';
    return { result: false, errorMsg };
  }

  let len = value.length;
  if (len < 3) {
    errorMsg = 'Account name should be longer.';
    return { result: false, errorMsg };
  }
  if (len > 16) {
    errorMsg = 'Account name should be shorter.';
    return { result: false, errorMsg };
  }

  const ref = value.split('.');
  len = ref.length;
  for (let i = 0; i < len; i += 1) {
    const label = ref[i];
    if (label.length < 3) {
      errorMsg = 'Each account segment be longer.';
      return { result: false, errorMsg };
    }

    if (!/^[a-z]/.test(label)) {
      errorMsg = 'Each account segment should start with a letter.';
      return { result: false, errorMsg };
    }

    if (!/^[a-z0-9-]*$/.test(label)) {
      errorMsg = 'Each account segment have only letters, digits, or dashes.';
      return { result: false, errorMsg };
    }

    if (!/[a-z0-9]$/.test(label)) {
      errorMsg = 'Each account segment end with a letter or digit.';
      return { result: false, errorMsg };
    }
  }

  return { result: true };
}

async function checkAccountName(new_account_name) {
  const ssVal = isValidAccountName(new_account_name);
  if (!ssVal.result) return { result: ssVal.result, errorMsg: ssVal.errorMsg };
  const res = await client.database.call('get_accounts', [[new_account_name]]);
  return { result: !res.length };
}

function createAccountTx(seed, new_account_name) {
  const recheck = checkAccountName(new_account_name);
  if (!recheck.result) return { result: false };

  const ownerKey = dhive.PrivateKey.fromSeed(`${new_account_name}owner${seed}`);
  const activeKey = dhive.PrivateKey.fromSeed(`${new_account_name}active${seed}`);
  const postingKey = dhive.PrivateKey.fromSeed(`${new_account_name}posting${seed}`);
  const memoKey = dhive.PrivateKey.fromSeed(`${new_account_name}memo${seed}`);

  HIVE_OPS.push(['create_claimed_account', {
    creator,
    new_account_name,
    owner: {
      weight_threshold: 1,
      account_auths: [],
      key_auths: [
        [ownerKey.createPublic(), 1]
      ]
    },
    active: {
      weight_threshold: 1,
      account_auths: [],
      key_auths: [
        [activeKey.createPublic(), 1]
      ]
    },
    posting: {
      weight_threshold: 1,
      account_auths: [],
      key_auths: [
        [postingKey.createPublic(), 1]
      ]
    },
    memo_key: memoKey.createPublic(),
    json_metadata: '',
    extensions: []
  }]);

  return {
    password: seed,
    owner: ownerKey.toString(),
    active: activeKey.toString(),
    posting: postingKey.toString(),
    memo: memoKey.toString()
  };
}

function createAccount(token, new_account_name) {
  const seed = crypto.randomBytes(16).toString('hex');
  const creds = createAccountTx(seed, new_account_name);
  db.serialize(() => {
    db.run("UPDATE tokens SET redeemed = DATE('now'), account = ? WHERE id = ?", [new_account_name, token]);
  });
  sendOps();
  return { result: true, creds };
}

function dbInit() {
  db.prepare('CREATE TABLE IF NOT EXISTS tokens (id TEXT PRIMARY KEY, redeemed DATE, account TEXT)').run().finalize();
  db.serialize(() => {
    db.get('SELECT EXISTS (SELECT 1 FROM tokens)', (err, row) => {
      if (err) {
        console.log(err);
        throw new Error('Error evaluating token db');
      }
      if (row === undefined || Object.values(row)[0] === 0) {
        let uuid = '';
        db.serialize(() => {
          db.run('begin transaction');
          for (let i = 0; i <= NUM_TOKENS; i += 1) {
            uuid = crypto.randomBytes(8).toString('hex');
            db.run('insert into tokens(id) values (?)', uuid);
          }
          db.run('commit');
        });
      }
    });
  });
}

// eslint-disable-next-line consistent-return
function tokenValidator(req, res, next) {
  if (req.body.token) {
    db.get('SELECT id FROM tokens WHERE id=? AND redeemed IS NULL', [req.body.token], (err, row) => {
      if (err) return next(err);
      if (row !== undefined) {
        return next();
      }
      return next('Token invalid or already used.');
    });
  } else {
    return next('Token invalid or missing.');
  }
}

const app = express();
const port = process.env.HTTP_PORT;

app.use(express.json());
app.use('/ui', express.static('static'));
app.use('/signup', tokenValidator);

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  res.status(400);
  res.json({ errorMsg: err });
});

app.post('/signup/check', async (req, res) => res.json(await checkAccountName(req.body.account.toLowerCase())));
app.post('/signup/confirm', (req, res) => res.json(createAccount(req.body.token, req.body.account.toLowerCase())));

// execution

dbInit();

app.listen(port, () => {
  if (TEST_MODE) console.log('Server running in TEST MODE, no transactions will broadcast');
  else console.log('Server running in PRODUCTION MODE, transactions will broadcast');
  console.log(`Onboarding app server started on port ${port}`);
});
