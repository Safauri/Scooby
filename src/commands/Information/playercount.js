const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    StringSelectMenuBuilder,
    MessageFlags,
} = require('discord.js');
const { queryDatabase } = require('../../utils/utls');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('playercount')
        .setDescription('Shows active members and total registered players.')
        .setIntegrationTypes([0, 1])
        .setContexts([0]),

    async execute(interaction) {
        try {
            const selectedPlatform = 'all';
            const pageSize = 10;
            const filter = selectedPlatform === 'all'
                ? "last_online > NOW() - INTERVAL 2 MINUTE"
                : "last_online > NOW() - INTERVAL 2 MINUTE AND platform_name IN ('xbox360', 'ps3')";

            const [activeResults, [{ total_players = 0 } = {}]] = await Promise.all([
                queryDatabase(`SELECT gamertag, platform_name FROM members WHERE ${filter}`),
                queryDatabase(`SELECT COUNT(*) AS total_players FROM members`)
            ]);

            const playerCount = activeResults.length;
            const totalPages = Math.max(1, Math.ceil(playerCount / pageSize));
            const playersOnPage = activeResults.slice(0, pageSize);
            const gamertags = playersOnPage.length
                ? playersOnPage.map(p => `> ${p.gamertag} (${p.platform_name || 'Unknown'})`).join('\n')
                : 'No active members found.';

            const embed = new EmbedBuilder()
                .setColor('Red')
                .setTitle(`Current Players Online - ${selectedPlatform === 'all' ? 'All Platforms' : selectedPlatform.toUpperCase()}`)
                .setThumbnail(process.env.LOGO)
                .setDescription(`${playerCount} player(s) online:\n\n${gamertags}\n\n**Total Players Registered**: ${total_players}`)
                .setFooter({ text: playerCount ? `Page 1 of ${totalPages}` : 'No active players' })
                .setTimestamp();

            const platformSelect = new StringSelectMenuBuilder()
                .setCustomId('platform_filter')
                .setPlaceholder('Filter by platform')
                .addOptions([
                    { label: 'All Platforms', value: 'all', default: true },
                    { label: 'Xbox', value: 'xbox360' },
                    { label: 'PlayStation', value: 'ps3' }
                ]);

            const pageButtons = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('previous_page').setEmoji('ArrowBackward:1383786315254075423').setStyle(ButtonStyle.Secondary).setDisabled(true),
                new ButtonBuilder().setCustomId('next_page').setEmoji('ArrowForward:1383786328088510604').setStyle(ButtonStyle.Secondary).setDisabled(totalPages === 1)
            );

            await interaction.reply({
                embeds: [embed],
                components: [
                    new ActionRowBuilder().addComponents(platformSelect),
                    pageButtons
                ]
            });

        } catch (err) {
            console.error('[PLAYERCOUNT] Database error:', err);
            await interaction.reply({
                content: 'An error occurred while fetching player data.',
                flags: MessageFlags.Ephemeral
            });
        }
    },
};