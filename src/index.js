const {
    Client,
    GatewayIntentBits,
    Collection,
    Partials
} = require('discord.js');
const fs = require('fs');
require('dotenv').config();

const client = new Client({
    intents: [Object.keys(GatewayIntentBits)],
    partials: [Object.keys(Partials)]
})

client.commands = new Collection();

const handlers = fs.readdirSync('./src/handlers').filter(file => file.endsWith('.js'));

for (const handler of handlers) {
    require(`./handlers/${handler}`)(client);
}

client.login(process.env.token)