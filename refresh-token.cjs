const { OAuth2Client } = require('google-auth-library');
const fs = require('fs');
const path = require('path');

async function refreshToken() {
  try {
    const keysPath = path.join(process.env.HOME, '.config', 'google-docs-mcp', 'gcp-oauth.keys.json');
    const tokenPath = path.join(process.env.HOME, '.config', 'google-docs-mcp', '.gcp-saved-tokens.json');

    const keys = JSON.parse(fs.readFileSync(keysPath, 'utf8'));
    const tokens = JSON.parse(fs.readFileSync(tokenPath, 'utf8'));

    const oauth2Client = new OAuth2Client(
      keys.installed.client_id,
      keys.installed.client_secret,
      keys.installed.redirect_uris[0]
    );

    oauth2Client.setCredentials({
      refresh_token: tokens.refresh_token
    });

    const newTokens = await oauth2Client.refreshAccessToken();
    oauth2Client.setCredentials(newTokens.credentials);

    // Update the token file with new access_token
    const updatedTokens = {
      ...tokens,
      access_token: newTokens.credentials.access_token,
      expiry_date: newTokens.credentials.expiry_date
    };

    fs.writeFileSync(tokenPath, JSON.stringify(updatedTokens, null, 2), { mode: 0o600 });

    console.log('✅ Token refreshed successfully!');
  } catch (error) {
    console.error('❌ Error refreshing token:', error.message);
  }
}

refreshToken();