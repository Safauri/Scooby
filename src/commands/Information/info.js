const {
    queryDatabase,
    formatExactTime
} = require('../../utils/utls');
const {
    EmbedBuilder,
    ButtonBuilder,
    ButtonStyle,
    ActionRowBuilder,
    SlashCommandBuilder,
    MessageFlags,
} = require('discord.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('info')
        .setDescription('Get your Discord and gamertag information.')
        .setIntegrationTypes([0, 1])
        .setContexts([0]),

    async execute(interaction) {
        const discordId = interaction.user.id;

        try {
            const [userInfo] = await queryDatabase(
                'SELECT gamertag, linkdiscord, crew_tag, last_online FROM members WHERE discordid = ?',
                [discordId]
            );

            if (!userInfo) {
                return interaction.reply({
                    embeds: [new EmbedBuilder()
                        .setColor('Red')
                        .setTitle('No Information Found')
                        .setDescription('No information found for your Discord ID. Please link your gamertag using the `/link` command.')
                        .setFooter({
                            text: 'Info Command'
                        })
                        .setTimestamp()
                    ],
                    flags: MessageFlags.Ephemeral,
                });
            }

            const {
                gamertag = 'Not Set',
                    linkdiscord = 0,
                    crew_tag = null,
                    last_online = null,
            } = userInfo;

            const formattedLastOnline = last_online ? formatExactTime(last_online) : 'Not Available';

            const [crewDetails] = crew_tag
                ?
                await queryDatabase(
                    'SELECT crew_name, crew_color, crew_motto, crew_owner FROM crews WHERE crew_tag = ?',
                    [crew_tag]
                ) :
                [{}];

            const isOwner = crewDetails ?.crew_owner === discordId;
            const crewColor = crewDetails ?.crew_color || 'Red';

            const currentCrewDetails = crewDetails && !isOwner ? [
                '',
                '**Current Crew**:',
                `  **Name**: ${crewDetails.crew_name || 'Not Set'}`,
                `  **Tag**: ${crew_tag}`,
                `  **Color**: ${crewColor}`,
                `  **Motto**: ${crewDetails.crew_motto || 'Not Set'}`,
                `  **Owner**: ${
                    await interaction.client.users
                        .fetch(crewDetails.crew_owner)
                        .then(u => u.username)
                        .catch(() => 'Unknown')
                }`,
            ] : [];

            const ownedCrewDetails = isOwner ?
                await queryDatabase(
                    'SELECT crew_name, crew_tag, crew_color, crew_motto FROM crews WHERE crew_owner = ?',
                    [discordId]
                ).then(result => result.length > 0 ? [
                    '',
                    '**Owned Crew**:',
                    `  **Name**: ${result[0].crew_name}`,
                    `  **Tag**: ${result[0].crew_tag}`,
                    `  **Color**: ${result[0].crew_color || 'Not Set'}`,
                    `  **Motto**: ${result[0].crew_motto || 'Not Set'}`,
                ] : []) :
                [];

            const embed = new EmbedBuilder()
                .setColor(crewColor)
                .setTitle('User Information')
                .setDescription([
                    `**Discord ID**: ||${discordId}||`,
                    `**Gamertag**: ||${gamertag}||`,
                    `**Crew Tag**: ${crew_tag || 'Not Set'}`,
                    `**Link Status**: ${linkdiscord === 1 ? 'Linked' : 'Not Linked'}`,
                    `**Last Online**: ${formattedLastOnline}`,
                    ...currentCrewDetails,
                    ...ownedCrewDetails,
                ].join('\n'))
                .setFooter({
                    text: 'Info Command'
                })
                .setTimestamp();

            const disableLeaveCrewButton = crew_tag === '127';

            return interaction.reply({
                embeds: [embed],
                components: [new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                    .setCustomId(`leave_crew_${discordId}`)
                    .setLabel('Leave Crew')
                    .setStyle(ButtonStyle.Secondary)
                    .setDisabled(disableLeaveCrewButton),
                    new ButtonBuilder()
                    .setCustomId(`unlink_${discordId}`)
                    .setLabel('Unlink Gamertag')
                    .setStyle(ButtonStyle.Danger)
                )],
                flags: MessageFlags.Ephemeral,
            });

        } catch (err) {
            console.error('[INFO] Error:', err);
            return interaction.reply({
                content: '❌ An error occurred while retrieving your information. Please try again later.',
                flags: MessageFlags.Ephemeral,
            });
        }
    },
};