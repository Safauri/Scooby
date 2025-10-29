const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    PermissionsBitField,
    MessageFlags,
} = require('discord.js');
const {
    queryDatabase,
    formatExactTime
} = require('../../utils/utls');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('playerinfo')
        .setDescription('Search for a user\'s name in the database.')
        .setDefaultMemberPermissions(PermissionsBitField.Flags.Administrator)
        .addStringOption(option =>
            option.setName('name')
            .setDescription('The name of the user to search.')
            .setRequired(true)
        )
        .setIntegrationTypes([0, 1])
        .setContexts([0]),

    async execute(interaction) {
        const gamertag = interaction.options.getString('name');

        try {
            const [player] = await queryDatabase(
                'SELECT * FROM members WHERE gamertag = ?',
                [gamertag]
            );

            if (!player) {
                return interaction.reply({
                    embeds: [new EmbedBuilder()
                        .setColor('Red')
                        .setTitle('No Player Found')
                        .setDescription(`No player found with the gamertag: **${gamertag}**.`)
                        .setFooter({
                            text: 'Player Info Command'
                        })
                        .setTimestamp()
                    ],
                    flags: MessageFlags.Ephemeral,
                });
            }

            const {
                xuid,
                gamertag: playerGamertag,
                crew_id,
                crew_tag,
                session_ticket,
                session_key,
                linkdiscord,
                discordid,
                last_online,
                banned,
                discordcode,
                platform_name,
            } = player;

            const isBanned = banned === 1;
            const [ownedCrew] = await queryDatabase(
                'SELECT * FROM crews WHERE crew_owner = ?',
                [discordid]
            );

            const formattedLastOnline = formatExactTime(last_online);

            const embedDescription = [
            `**Discord ID**: ||${discordid || 'Not Linked'}||`,
            `**Discord Code**: ||${discordcode || 'Not Set'}||`,
            `**Platform**: ${platform_name || 'Unknown'}`,
            `**Gamertag**: ||${playerGamertag}||`,
            `**XUID**: ||${xuid || 'Not Available'}||`,
            `**Clan Tag**: ${crew_tag || 'Not Set'}`,
            `**Crew ID**: ${crew_id || 'Not Set'}`,
            `**Session Key**: ${session_key ? `${session_key.slice(0, 8)}...${session_key.slice(-8)}` : 'Not Set'}`,
            `**Session Ticket**: ${session_ticket ? `${session_ticket.slice(0, 8)}...${session_ticket.slice(-8)}` : 'Not Set'}`,
            `**Link Status**: ${linkdiscord === 1 ? 'Linked' : 'Not Linked'}`,
            `**Last Online**: ${formattedLastOnline}`,
            `**Ban Status**: ${isBanned ? 'Banned' : 'Not Banned'}`,
            ownedCrew
                ? `**Owned Crew**: ${ownedCrew.crew_name} (Tag: ${ownedCrew.crew_tag})`
                : '**Owned Crew**: None',
            crew_tag
                ? `**Member of Crew**: ${crew_tag} (ID: ${crew_id})`
                : '**Member of Crew**: None',
        ].join('\n');

            const embed = new EmbedBuilder()
                .setColor(ownedCrew ?.crew_color || 'Red')
                .setTitle(`Player Information: ${playerGamertag}`)
                .setDescription(embedDescription)
                .setFooter({
                    text: 'Player Info Command'
                })
                .setTimestamp();

            const button = new ButtonBuilder()
                .setCustomId(isBanned ? `unban_user_${xuid}` : `ban_user_${xuid}`)
                .setLabel(isBanned ? 'Unban User' : 'Ban User')
                .setStyle(isBanned ? ButtonStyle.Success : ButtonStyle.Danger);

            const row = new ActionRowBuilder().addComponents(button);

            return interaction.reply({
                embeds: [embed],
                components: [row],
                flags: MessageFlags.Ephemeral,
            });

        } catch (err) {
            console.error('[PLAYERINFO] Database error:', err);
            return interaction.reply({
                content: 'An error occurred while accessing the database. Please try again later.',
                flags: MessageFlags.Ephemeral,
            });
        }
    },
};