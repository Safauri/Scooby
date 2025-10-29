const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    MessageFlags
} = require('discord.js');
const {
    queryDatabase
} = require('../../utils/utls');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('crews')
        .setDescription('Check your crew status and manage crew options')
        .setIntegrationTypes([0, 1])
        .setContexts([0]),

    async execute(interaction) {
        const discordId = interaction.user.id;

        try {
            const [
                [{
                    linkdiscord
                } = {}],
                [{
                    crew_tag
                } = {}]
            ] = await Promise.all([
                queryDatabase('SELECT linkdiscord FROM members WHERE discordid = ?', [discordId]),
                queryDatabase('SELECT crew_tag FROM members WHERE discordid = ?', [discordId])
            ]);

            if (!linkdiscord) {
                return interaction.reply({
                    content: '❌ You are not linked to a crew system account. Please link your account first.',
                    flags: MessageFlags.Ephemeral
                });
            }

            if (crew_tag === '127') {
                const embed = new EmbedBuilder()
                    .setColor('Red')
                    .setTitle('Special Crew Status')
                    .setThumbnail(process.env.LOGO)
                    .setDescription('You have a special crew tag (127). You can join or create a new crew without leaving your current crew.')
                    .setFooter({
                        text: 'Crew Management System'
                    })
                    .setTimestamp();

                const buttons = new ActionRowBuilder().addComponents(
                    new ButtonBuilder().setCustomId('join_crew_page_').setLabel('Join Crew').setStyle(ButtonStyle.Success),
                    new ButtonBuilder().setCustomId('create_crew').setLabel('Create Crew').setStyle(ButtonStyle.Primary),
                    new ButtonBuilder().setCustomId('join_crew_with_code').setLabel('Join with Invite Code').setStyle(ButtonStyle.Secondary)
                );

                return interaction.reply({
                    embeds: [embed],
                    components: [buttons],
                    flags: MessageFlags.Ephemeral
                });
            }

            const [
                [crewDetails] = [],
                [{
                    member_count = 0
                } = {}]
            ] = await Promise.all([
                queryDatabase('SELECT crew_owner, crew_color, crew_public, crew_invite FROM crews WHERE crew_tag = ?', [crew_tag]),
                queryDatabase('SELECT COUNT(*) AS member_count FROM members WHERE crew_tag = ?', [crew_tag])
            ]);

            if (!crewDetails) {
                return interaction.reply({
                    content: '❌ Crew information could not be retrieved. Please try again later.',
                    flags: MessageFlags.Ephemeral
                });
            }

            const isOwner = crewDetails.crew_owner === discordId;
            const ownerName = isOwner ?
                'You (Crew Owner)' :
                await interaction.client.users.fetch(crewDetails.crew_owner).then(u => u.username).catch(() => 'Unknown');

            const inviteCode = isOwner && crewDetails.crew_public === 0 ?
                `**Invite Code:** Use **${crewDetails.crew_invite || 'Not Set'}** to invite members.\n` :
                '';

            const embed = new EmbedBuilder()
                .setColor(crewDetails.crew_color || 'Green')
                .setTitle('Your Crew')
                .setDescription(`You are part of the crew with tag **${crew_tag}**.\n\n**Owner:** ${ownerName}\n**Members:** ${member_count}\n${inviteCode}`)
                .setFooter({
                    text: 'Crew Management System'
                })
                .setTimestamp();

            const buttons = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId('view_crew_details').setLabel('View Crew Details').setStyle(ButtonStyle.Secondary),
                new ButtonBuilder().setCustomId('edit_crew_tag').setLabel('Edit Crew Status').setStyle(ButtonStyle.Secondary).setDisabled(!isOwner),
                new ButtonBuilder().setCustomId('delete_crew').setLabel('Delete Crew').setStyle(ButtonStyle.Danger).setDisabled(!isOwner)
            );

            await interaction.reply({
                embeds: [embed],
                components: [buttons],
                flags: MessageFlags.Ephemeral
            });

        } catch (err) {
            console.error('[CREWS COMMAND] Database error:', err);
            await interaction.reply({
                content: '❌ An error occurred while retrieving crew information. Please try again later.',
                flags: MessageFlags.Ephemeral
            });
        }
    }
};