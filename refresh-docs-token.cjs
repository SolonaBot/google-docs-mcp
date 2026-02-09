const { OAuth2Client } = require('google-auth-library');
const fs = require('fs');
const path = require('path');

async function refreshDocsToken() {
  try {
    // Read OAuth credentials
    const keysPath = path.join(process.env.HOME, '.config', 'google-docs-mcp', 'gcp-oauth.keys.json');
    const tokenPath = path.join(process.env.HOME, '.config', 'google-docs-mcp', '.gcp-saved-tokens.json');

    const keys = JSON.parse(fs.readFileSync(keysPath, 'utf8'));

    // Create OAuth2 client
    const oauth2Client = new OAuth2Client(
      keys.installed.client_id,
      keys.installed.client_secret,
      keys.installed.redirect_uris[0]
    );

    console.log('Authenticating Google Docs...');

    // Perform OAuth flow
    const authUrl = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: [
        'https://www.googleapis.com/auth/documents',
        'https://www.googleapis.com/auth/drive.file'
      ],
    });

    console.log('Authorize this app by visiting this url:', authUrl);

    const readline = require('readline');
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    rl.question('Enter the code from that page here: ', async (code) => {
      rl.close();

      const { tokens } = await oauth2Client.getToken(code);
      oauth2Client.setCredentials(tokens);

      // Save tokens
      const tokenData = {
        type: 'authorized_user',
        client_id: keys.installed.client_id,
        client_secret: keys.installed.client_secret,
        refresh_token: tokens.refresh_token,
      };

      fs.writeFileSync(tokenPath, JSON.stringify(tokenData, null, 2), { mode: 0o600 });

      console.log('✅ Google Docs token saved successfully!');
    });

  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
}

refreshDocsToken();