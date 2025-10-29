const { 
    SlashCommandBuilder, 
    EmbedBuilder, 
    ActionRowBuilder, 
    ButtonBuilder, 
    ButtonStyle, 
    MessageFlags
} = require('discord.js');
const { queryDatabase } = require('../../utils/utls');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('listcrews')
        .setDescription('Display all existing crews and their owners')
        .setIntegrationTypes([0, 1])
        .setContexts([0]),
    async execute(interaction) {
        try {
            const crews = await queryDatabase(
                'SELECT crew_tag, crew_name, crew_owner, crew_motto, crew_invite FROM crews'
            );

            if (!crews.length) {
                return interaction.reply({
                    embeds: [
                        new EmbedBuilder()
                            .setColor('Red')
                            .setTitle('No Crews Found')
                            .setDescription('There are currently no crews available.')
                            .setFooter({ text: 'Crew Info Command' })
                            .setTimestamp(),
                    ],
                    flags: MessageFlags.Ephemeral,
                });
            }

            const crewsWithMembers = await Promise.all(
                crews.map(async (crew) => {
                    const [{ count }] = await queryDatabase(
                        'SELECT COUNT(*) AS count FROM members WHERE crew_tag = ?',
                        [crew.crew_tag]
                    );
                    let ownerName;
                    try {
                        const user = await interaction.client.users.fetch(crew.crew_owner);
                        ownerName = user.username;
                    } catch (err) {
                        console.error('[ERROR] Fetching owner username:', err);
                        ownerName = 'Unknown';
                    }

                    return {
                        ...crew,
                        owner_name: ownerName,
                        member_count: count || 0,
                        visibility: crew.crew_invite === 0 ? 'Private' : 'Public',
                    };
                })
            );

            const itemsPerPage = 5;
            const totalPages = Math.ceil(crewsWithMembers.length / itemsPerPage);
            let currentPage = 0;

            const renderPage = (page) => {
                const startIndex = page * itemsPerPage;
                const currentCrews = crewsWithMembers.slice(startIndex, startIndex + itemsPerPage);

                return new EmbedBuilder()
                    .setColor('Red')
                    .setTitle('Crew Information')
                    .setThumbnail(process.env.LOGO)
                    .setDescription(
                        `Page **${page + 1}** of **${totalPages}**\n\n` +
                        currentCrews
                            .map(crew => 
                                `> **Crew Name:** ${crew.crew_name || 'Unnamed Crew'}\n` +
                                `> **Crew Tag:** ${crew.crew_tag}\n` +
                                `> **Owner:** ${crew.owner_name}\n` +
                                `> **Members:** ${crew.member_count}\n` +
                                `> **Crew Motto:** ${crew.crew_motto || 'No Motto Set'}\n` +
                                `> **Visibility:** ${crew.visibility}`
                            )
                            .join('\n\n')
                    )
                    .setFooter({ text: 'Crew Management System' })
                    .setTimestamp();
            };

            const createActionRow = (page) => 
                new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId(`prev_page_${page}`)
                        .setLabel('Previous')
                        .setStyle(ButtonStyle.Secondary)
                        .setDisabled(page === 0),
                    new ButtonBuilder()
                        .setCustomId(`next_page_${page}`)
                        .setLabel('Next')
                        .setStyle(ButtonStyle.Secondary)
                        .setDisabled(page >= totalPages - 1)
                );

            await interaction.reply({
                embeds: [renderPage(currentPage)],
                components: [createActionRow(currentPage)],
            });

            setTimeout(async () => {
                await interaction.editReply({ components: [] }).catch(console.error);
            }, 65000);
        } catch (error) {
            console.error('[CREW INFO] Error:', error);
            return interaction.reply({
                content: '❌ An error occurred while retrieving crew information. Please try again later.',
                ephemeral: true,
            });
        }
    },
};