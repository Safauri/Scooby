const {
    Events,
    EmbedBuilder
} = require('discord.js');
const cooldowns = new Map();
const COOLDOWN_MS = 300000; // 5 minutes
const DELETE_MS = 15000; // 15 seconds

const triggers = {
    '1344052794474107000': {
        keywords: ['/discordlink'],
        embed: new EmbedBuilder()
            .setColor('Red')
            .setTitle('Clients Information')
            .setDescription(
                `You only need a link if you're looking to **create a crew**. In that case, just use the \`/crews\` command.\n\n` +
                `If you're simply joining, grab the client for your system:\n` +
                `• **PS3 client** — available in <#1378496462693994618>\n` +
                `• **Xbox 360 client** — available in <#1326716248305958942>\n\n`
            )
            .setFooter({
                text: 'Quick Reference'
            })
            .setTimestamp()
    },
    '1340753995471519805': {
        keywords: ["dlc's", "dlc"],
        embed: new EmbedBuilder()
            .setColor('Yellow')
            .setTitle('DLC Information')
            .setDescription(
                'Check the pinned messages in this channel for DLC details.\n\n' +
                `If you're simply joining, grab the client for your system:\n` +
                `• **PS3 client** — available in <#1378496462693994618>\n` +
                `• **Xbox 360 client** — available in <#1326716248305958942>\n\n`
            )
            .setFooter({
                text: 'Quick Reference'
            })
            .setTimestamp()
    },
    // '1340753995471519805': {
    //     keywords: ["downloads"],
    //     embed: new EmbedBuilder()
    //         .setColor('Yellow')
    //         .setTitle('DLC Information')
    //         .setDescription(
    //             'Check the pinned messages in this channel for DLC details.\n\n' +
    //             `If you're simply joining, grab the client for your system:\n` +
    //             `• **PS3 client** — available in <#1378496462693994618>\n` +
    //             `• **Xbox 360 client** — available in <#1326716248305958942>\n\n`
    //         )
    //         .setFooter({
    //             text: 'Quick Reference'
    //         })
    //         .setTimestamp()
    // }
};

module.exports = {
    name: Events.MessageCreate,
    async execute(message) {
        if (message.author.bot) return;

        const trigger = triggers[message.channel.id];
        if (!trigger) return;

        const contentLower = message.content.toLowerCase();
        const matched = trigger.keywords.find(k => contentLower.includes(k));
        if (!matched) return;

        const now = Date.now();
        const last = cooldowns.get(message.author.id) || 0;
        if (now - last < COOLDOWN_MS) return;

        cooldowns.set(message.author.id, now);

        const reply = await message.reply({
            embeds: [trigger.embed]
        });
        setTimeout(() => reply.delete().catch(() => {}), DELETE_MS);
    }
};