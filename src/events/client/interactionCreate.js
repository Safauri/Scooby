const {
    WebhookClient,
    Events,
    EmbedBuilder,
    ActionRowBuilder,
    TextInputBuilder,
    ModalBuilder,
    ButtonStyle,
    TextInputStyle,
    ButtonBuilder,
    PermissionsBitField,
    MessageFlags,
    StringSelectMenuBuilder
} = require('discord.js');
const {
    queryDatabase,
    generatePrivateCrewCode,
    formatExactTime
} = require('../../utils/utls');
const fs = require('fs').promises;
const path = require('path');

const MAX_CREW_NAME_LENGTH = 20;
const MAX_CREW_TAG_LENGTH = 4;
const MAX_CREW_MOTTO_LENGTH = 30;
const MAX_CREW_COLOR_LENGTH = 11;
const CREWS_FOLDER_PATH = "";
const DEFAULT_CREW_TAG = "127";
const DEFAULT_CREW_ID = 68330145;
const BLOCKED_WORDS = ['team', 'admin', 'moderator', 'helper']; // no more larpinge

const uve = new WebhookClient({
    url: process.env.WEBHOOK_URL
});

async function sendErrorResponse(interaction, message) {
    return interaction.reply({
        embeds: [new EmbedBuilder().setColor('Red').setDescription(`❌ ${message}`)],
        flags: MessageFlags.Ephemeral
    });
}

async function isUserInCrew(discordId) {
    const [memberData] = await queryDatabase('SELECT crew_tag FROM members WHERE discordid = ?', [discordId]);
    return memberData ?.crew_tag && !/(127)/.test(memberData.crew_tag);
}

async function isCrewOwner(discordId) {
    const [crewData] = await queryDatabase('SELECT crew_id FROM crews WHERE crew_owner = ?', [discordId]);
    return !!crewData;
}

function validateColorInput(input) {
    const hexColorPattern = /^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})$/i;
    const rgbColorPattern = /^(\d{1,3})[, ]\s*(\d{1,3})[, ]\s*(\d{1,3})$/;

    if (hexColorPattern.test(input)) {
        return input.startsWith("#") ? input : `#${input}`;
    }

    if (rgbColorPattern.test(input)) {
        const [r, g, b] = input.split(/[, ]+/).map(Number);
        return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1).toUpperCase()}`;
    }

    return '#000001'; // Default color if invalid
}

async function getPaginatedData(interaction, query, params = [], itemsPerPage = 10) {
    const [data, totalCount] = await Promise.all([
        queryDatabase(query, params),
        queryDatabase(`SELECT COUNT(*) as count FROM (${query}) as subquery`, params)
    ]);
    
    return {
        data,
        totalPages: Math.ceil(totalCount[0].count / itemsPerPage)
    };
}

async function handleCommandInteraction(interaction, client) {
    const command = client.commands.get(interaction.commandName);
    if (!command) return;
    await command.execute(interaction, client);
}

async function handleButtonInteraction(interaction) {
    const {
        customId,
        user,
        message
    } = interaction;

    try {
        if (user.id !== message.interaction ?.user.id) {
            return sendErrorResponse(interaction, 'You are not authorized to use this button.');
        }

        const buttonHandlers = {
            'prev_page_': handleCrewInfoPagination,
            'next_page_': handleCrewInfoPagination,
            'refresh_members': handleMemberPagination,
            'previous_page': handleMemberPagination,
            'next_page': handleMemberPagination,
            'create_crew': handleCreateCrew,
            'ban_user_': handleUserManagementButton,
            'unban_user_': handleUserManagementButton,
            'reset_user_': handleUserManagementButton,
            'leave_crew_': handleLeaveCrew,
            'view_crew_details': handleViewCrewDetails,
            'delete_crew': handleDeleteCrew,
            'back_to_info': handleBackToInfo,
            'back_to_main': handleBackToCrew,
            'edit_crew_tag': handleEditCrewTagButton,
            'join_crew_with_code': handleJoinCrewWithCode,
            'unlink_': handleUnlinkGamertag,
            'join_crew_page_': handleJoinCrewPage,
            'confirmjoin_': handleJoinCrewConfirmation,
            'canceljoin': handleCancelJoinRequest
        };

        const handler = Object.entries(buttonHandlers)
            .find(([prefix]) => customId.startsWith(prefix) || customId === prefix) ?.[1];

        if (handler) return await handler(interaction);
        console.warn(`[BUTTON INTERACTION] Unhandled customId: ${customId}`);
    } catch (error) {
        console.error(`[BUTTON INTERACTION] Error: ${error.stack}`);
    }
}

async function handleModalSubmit(interaction) {
    try {
        const modalHandlers = {
            'edit_crew_tag_modal': handleEditCrewTagModalSubmit,
            'create_crew_modal': handleCreateCrewModalSubmit,
            'join_crew_modal': handleJoinCrewModalSubmit
        };

        const handler = modalHandlers[interaction.customId];
        if (handler) return await handler(interaction);
        console.warn(`[MODAL SUBMIT] Unhandled customId: ${interaction.customId}`);
    } catch (error) {
        console.error(`[MODAL INTERACTION] Error:`, error);
    }
}

async function handleSelectMenuInteraction(interaction) {
    if (!interaction.isStringSelectMenu()) return;

    const {
        customId,
        values
    } = interaction;

    if (customId === 'platform_filter') {
        return handleSelectPlatform(interaction);
    }

    if (customId.startsWith('join_crew_menu_page_')) {
        const crewTag = values[0].replace('join_crew_selected_', '');
        const [crew] = await queryDatabase(
            'SELECT crew_name FROM crews WHERE crew_tag = ?',
            [crewTag]
        );

        const embed = new EmbedBuilder()
            .setColor('Red')
            .setDescription(
                `✅ You selected **${crew?.crew_name || 'Unknown'}** (Tag: ${crewTag}). Would you like to join this crew?`
            );

        const buttons = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
            .setCustomId(`confirmjoin_${crewTag}`)
            .setLabel('Join Crew')
            .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
            .setCustomId('canceljoin')
            .setLabel('Cancel')
            .setStyle(ButtonStyle.Danger)
        );

        return interaction.update({
            embeds: [embed],
            components: [buttons],
            flags: MessageFlags.Ephemeral
        });
    }
}

async function handleCreateCrew(interaction) {
    const discordId = interaction.user.id;

    try {
        const [userExists] = await queryDatabase(
            'SELECT gamertag FROM members WHERE discordid = ?',
            [discordId]
        );

        if (!userExists ?.gamertag) {
            return sendErrorResponse(interaction,
                'You are not linked in the system. Please verify yourself using the `/link` command.'
            );
        }

        if (await isCrewOwner(discordId)) {
            return sendErrorResponse(interaction,
                'You already own a crew. Please delete your existing crew before creating a new one.'
            );
        }

        if (await isUserInCrew(discordId)) {
            return sendErrorResponse(interaction,
                'You are currently a member of another crew. Please leave your current crew before creating a new one.'
            );
        }

        const modal = new ModalBuilder()
            .setCustomId('create_crew_modal')
            .setTitle('Create a New Crew')
            .addComponents(
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder()
                    .setCustomId('crew_name_input')
                    .setLabel('Enter Crew Name')
                    .setStyle(TextInputStyle.Short)
                    .setPlaceholder('E.g., The Invincibles')
                    .setMaxLength(MAX_CREW_NAME_LENGTH)
                    .setRequired(true)
                ),
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder()
                    .setCustomId('crew_tag_input')
                    .setLabel('Enter Crew Tag (4 characters max)')
                    .setStyle(TextInputStyle.Short)
                    .setPlaceholder('E.g., ABCD')
                    .setMaxLength(MAX_CREW_TAG_LENGTH)
                    .setRequired(true)
                ),
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder()
                    .setCustomId('crew_color_input')
                    .setLabel('Enter Crew Color (Hex Code) or RGB (R, G, B)')
                    .setStyle(TextInputStyle.Short)
                    .setPlaceholder('E.g., #3498db or 52, 152, 219')
                    .setMaxLength(MAX_CREW_COLOR_LENGTH)
                    .setRequired(true)
                ),
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder()
                    .setCustomId('crew_motto_input')
                    .setLabel('Enter Crew Motto (Optional)')
                    .setStyle(TextInputStyle.Short)
                    .setPlaceholder('E.g., United We Stand')
                    .setMaxLength(MAX_CREW_MOTTO_LENGTH)
                    .setRequired(false)
                ),
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder()
                    .setCustomId('crew_invite_input')
                    .setLabel('Is Crew Public? (Enter Yes or No)')
                    .setStyle(TextInputStyle.Short)
                    .setPlaceholder('Enter Yes or No')
                    .setMaxLength(3)
                    .setRequired(true)
                )
            );

        return interaction.showModal(modal);
    } catch (error) {
        console.error(`[CREATE CREW] Error: ${error.stack}`);
        return sendErrorResponse(interaction, 'An error occurred while processing your request. Please try again later.');
    }
}

async function handleCreateCrewModalSubmit(interaction) {
    try {
         await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const discordId = interaction.user.id;
        const crewId = Math.random().toString().slice(2, 10).padStart(8, '0');

        const crewName = interaction.fields.getTextInputValue('crew_name_input')?.trim();
        const crewTag = interaction.fields.getTextInputValue('crew_tag_input')?.trim().toUpperCase();
        const inputCrewColor = interaction.fields.getTextInputValue('crew_color_input')?.trim();
        const crewMotto = interaction.fields.getTextInputValue('crew_motto_input')?.trim() || 'Not Set';
        const inputCrewInvite = interaction.fields.getTextInputValue('crew_invite_input')?.trim().toLowerCase();

        if (!['yes', 'no'].includes(inputCrewInvite)) 
            return sendErrorResponse(interaction, 'Please specify crew visibility as "yes" (Public) or "no" (Private).');

        const crewPublic = inputCrewInvite === 'yes' ? 1 : 0;
        const inviteCode = crewPublic ? '' : generatePrivateCrewCode();

        if (!crewName || crewName.length > MAX_CREW_NAME_LENGTH) 
            return sendErrorResponse(interaction, `Crew Name must be at most ${MAX_CREW_NAME_LENGTH} characters.`);

        if (BLOCKED_WORDS.some(w => crewTag?.toLowerCase().includes(w))) 
            return sendErrorResponse(interaction, 'Oops! That crew tag includes a restricted word. Try something else.');

        const existingCrews = await queryDatabase(
            'SELECT crew_name, crew_tag FROM crews WHERE crew_name = ? OR crew_tag = ?',
            [crewName, crewTag]
        );

        if (existingCrews?.length) {
            const nameExists = existingCrews.some(row => row.crew_name?.toLowerCase() === crewName.toLowerCase());
            const tagExists = existingCrews.some(row => row.crew_tag?.toUpperCase() === crewTag);
            if (nameExists && tagExists) return sendErrorResponse(interaction, 'A crew with this name and tag already exists.');
            if (nameExists) return sendErrorResponse(interaction, 'Crew name is already taken. Choose a different name.');
            if (tagExists) return sendErrorResponse(interaction, 'Crew tag is already in use. Pick a unique tag.');
        }

        const crewColor = validateColorInput(inputCrewColor);

        await Promise.all([
            queryDatabase(
                'INSERT INTO crews (crew_id, crew_name, crew_tag, crew_owner, crew_color, crew_motto, crew_public, crew_invite) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [crewId, crewName, crewTag, discordId, crewColor, crewMotto, crewPublic, inviteCode]
            ),
            queryDatabase(
                'UPDATE members SET crew_tag = ?, crew_id = ? WHERE discordid = ?',
                [crewTag, crewId, discordId]
            )
        ]);

        const guild = interaction.guild;
        const membersRole = guild.roles.cache.get('1355742130102079579');
        const rolePosition = membersRole ? membersRole.position + 1 : 1;

        const crewRole = await guild.roles.create({
            name: crewTag,
            color: crewColor,
            hoist: true,
            position: rolePosition,
            permissions: [
                PermissionsBitField.Flags.ViewChannel,
                PermissionsBitField.Flags.SendMessages,
                PermissionsBitField.Flags.Connect,
                PermissionsBitField.Flags.Speak
            ]
        });

        const member = await guild.members.fetch(discordId);
        if (member) await member.roles.add(crewRole);

        const embed = new EmbedBuilder()
            .setColor(crewColor)
            .setTitle(`🎉 Crew **${crewName}** successfully created!`)
            .setThumbnail(process.env.LOGO)
            .setDescription([
                `**📛 Crew Name:** ${crewName}`,
                `**🏷 Crew Tag:** ${crewTag}`,
                `**🔑 Crew ID:** ${crewId}`,
                `**🎨 Crew Color:** ${crewColor}`,
                `**💬 Crew Motto:** ${crewMotto}`,
                `**🔓 Privacy:** ${crewPublic ? 'Public' : 'Private'}`,
                crewPublic ? '' : `**🔑 Invite Code:** ${inviteCode}`
            ].filter(Boolean).join('\n'))
            .setFooter({ text: 'Manage your crew effectively with our system!' })
            .setTimestamp();

        await interaction.editReply({ embeds: [embed], flags: MessageFlags.Ephemeral });
        await uve.send({
            embeds: [embed.setTitle('🚨 New Crew Created').setDescription(`**👑 Created By:** <@${discordId}>`)]
        });
    } catch (error) {
        console.error('[CREATE CREW MODAL ERROR]:', error);
        await interaction.followUp({
            content: '❌ An error occurred while creating the crew. Please try again later.',
            flags: MessageFlags.Ephemeral
        });
    }
}

async function handleEditCrewTagButton(interaction) {
    const discordId = interaction.user.id;

    try {
        const [crewData] = await queryDatabase(
            'SELECT crew_tag FROM members WHERE discordid = ?',
            [discordId]
        );

        if (!crewData ?.crew_tag) {
            return sendErrorResponse(interaction, 'You do not belong to a crew.');
        }

        const modal = new ModalBuilder()
            .setCustomId('edit_crew_tag_modal')
            .setTitle('Edit Crew Details')
            .addComponents(
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder()
                    .setCustomId('new_crew_name')
                    .setLabel('New Crew Name (optional)')
                    .setStyle(TextInputStyle.Short)
                    .setPlaceholder('E.g., The Invincibles')
                    .setMaxLength(MAX_CREW_NAME_LENGTH)
                    .setRequired(false)
                ),
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder()
                    .setCustomId('new_crew_tag')
                    .setLabel('New Crew Tag (4 max) (optional)')
                    .setStyle(TextInputStyle.Short)
                    .setPlaceholder('E.g., ABCD')
                    .setMaxLength(MAX_CREW_TAG_LENGTH)
                    .setRequired(false)
                ),
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder()
                    .setCustomId('new_crew_motto')
                    .setLabel('New Crew Motto (optional)')
                    .setStyle(TextInputStyle.Short)
                    .setPlaceholder('E.g., United We Stand')
                    .setMaxLength(MAX_CREW_MOTTO_LENGTH)
                    .setRequired(false)
                ),
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder()
                    .setCustomId('new_crew_color')
                    .setLabel('New Crew Color (HEX) (optional)')
                    .setStyle(TextInputStyle.Short)
                    .setPlaceholder('E.g., #FF5733')
                    .setMaxLength(MAX_CREW_COLOR_LENGTH)
                    .setRequired(false)
                ),
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder()
                    .setCustomId('new_crew_public')
                    .setLabel('Is Crew Public? (Enter Yes or No)')
                    .setStyle(TextInputStyle.Short)
                    .setPlaceholder('Enter Yes or No')
                    .setMaxLength(3)
                    .setRequired(true)
                )
            );

        return interaction.showModal(modal);
    } catch (error) {
        console.error(`[EDIT CREW TAG BUTTON] Error:`, error);
        return sendErrorResponse(interaction, 'An error occurred while processing your request. Please try again later.');
    }
}

async function handleEditCrewTagModalSubmit(interaction) {
    try {
        const discordId = interaction.user.id;
        const guild = interaction.guild;

        await interaction.editReply({
            embeds: [new EmbedBuilder()
                .setColor('Yellow')
                .setDescription('⏳ Processing your crew changes...')
            ]
        });

        const [crewDetails] = await queryDatabase(
            'SELECT crew_tag, crew_name, crew_motto, crew_color, crew_public, crew_invite FROM crews WHERE crew_owner = ?',
            [discordId]
        );

        if (!crewDetails) {
            return interaction.editReply({
                embeds: [new EmbedBuilder()
                    .setColor('Red')
                    .setDescription('❌ No crew found linked to your account.')
                ]
            });
        }

        const newCrewData = {
            name: interaction.fields.getTextInputValue('new_crew_name') ?.trim() || crewDetails.crew_name,
            tag: interaction.fields.getTextInputValue('new_crew_tag') ?.trim().toUpperCase() || crewDetails.crew_tag,
            motto: interaction.fields.getTextInputValue('new_crew_motto') ?.trim() || crewDetails.crew_motto || 'Not Set',
            color: validateColorInput(interaction.fields.getTextInputValue('new_crew_color') ?.trim() || crewDetails.crew_color),
            public: interaction.fields.getTextInputValue('new_crew_public') ?.trim().toLowerCase() === 'no' ? 0 : 1,
            invite: interaction.fields.getTextInputValue('new_crew_public') ?.trim().toLowerCase() === 'no' ? generatePrivateCrewCode() : crewDetails.crew_invite
        };

        if (newCrewData.tag !== crewDetails.crew_tag && newCrewData.tag.length !== MAX_CREW_TAG_LENGTH) {
            return interaction.editReply({
                embeds: [new EmbedBuilder().setColor('Red').setDescription('❌ Crew tag must be exactly 4 characters.')]
            });
        }

        await Promise.all([
            queryDatabase(
                'UPDATE crews SET crew_name = ?, crew_tag = ?, crew_motto = ?, crew_color = ?, crew_public = ?, crew_invite = ? WHERE crew_tag = ?',
                [newCrewData.name, newCrewData.tag, newCrewData.motto, newCrewData.color, newCrewData.public, newCrewData.invite, crewDetails.crew_tag]
            ),
            queryDatabase(
                'UPDATE members SET crew_tag = ? WHERE crew_tag = ?',
                [newCrewData.tag, crewDetails.crew_tag]
            )
        ]);

        const role = guild.roles.cache.find(r => r.name === crewDetails.crew_tag);
        if (role) {
            try {
                await role.setName(newCrewData.tag);
                await role.setColor(newCrewData.color);
            } catch (roleError) {
                console.error('Error updating crew role:', roleError);
            }
        }

        await interaction.editReply({
            embeds: [new EmbedBuilder()
                .setColor(newCrewData.color)
                .setTitle('✅ Crew Details Updated Successfully!')
                .setDescription(`
                    **📛 Crew Name:** ${newCrewData.name}
                    **🏷 Crew Tag:** ${newCrewData.tag}
                    **💬 Crew Motto:** ${newCrewData.motto}
                    **🎨 Crew Color:** ${newCrewData.color}
                    **🌐 Crew Visibility:** ${newCrewData.public ? 'Public' : `Private (Invite Code: ${newCrewData.invite})`}
                    **👑 Crew Owner:** <@${discordId}>`)
            ]
        });

        const user = await interaction.client.users.fetch(discordId);
        await uve.send({
            embeds: [
                new EmbedBuilder()
                .setColor(newCrewData.color || 'Red')
                .setTitle(`${user.username}'s Crew`)
                .setDescription(`
                        **📛 Crew Name:** ${newCrewData.name}
                        **🏷 Crew Tag:** ${newCrewData.tag}
                        **💬 Crew Motto:** ${newCrewData.motto}
                        **🎨 Crew Color:** ${newCrewData.color}
                        **🌐 Crew Visibility:** ${newCrewData.public ? 'Public' : `Private (Invite Code: ${newCrewData.invite})`}
                        **👑 Crew Owner:** <@${discordId}>
                    `)
                .setFooter({
                    text: 'Crew Management System'
                })
                .setTimestamp()
            ]
        });
    } catch (error) {
        console.error('[EDIT CREW MODAL ERROR]:', error);
        await interaction.followUp({
            embeds: [
                new EmbedBuilder()
                .setColor('Red')
                .setTitle('❌ Error Updating Crew')
                .setDescription('An error occurred while processing your request. Please try again later.')
            ],
            flags: MessageFlags.Ephemeral,
        });
    }
}

async function handleLeaveCrew(interaction) {
    const discordId = interaction.user.id;

    try {
        const [memberData] = await queryDatabase(
            'SELECT crew_tag FROM members WHERE discordid = ?',
            [discordId]
        );

        if (!memberData ?.crew_tag) {
            return sendErrorResponse(interaction, 'You are not currently in a crew.');
        }

        const crewTag = memberData.crew_tag;
        const [crewOwnerCheck] = await queryDatabase(
            'SELECT crew_owner FROM crews WHERE crew_tag = ?',
            [crewTag]
        );

        if (crewOwnerCheck ?.crew_owner === discordId) {
            return sendErrorResponse(interaction,
                `You are the owner of this crew (**${crewTag}**). You must delete the crew before leaving.`
            );
        }

        await queryDatabase(
            'UPDATE members SET crew_tag = ?, crew_id = ? WHERE discordid = ?',
            [DEFAULT_CREW_TAG, DEFAULT_CREW_ID, discordId]
        );

        const guild = interaction.guild;
        const member = await guild.members.fetch(discordId);
        const crewRole = guild.roles.cache.find(role => role.name === crewTag);
        if (crewRole) await member.roles.remove(crewRole);

        const embed = new EmbedBuilder()
            .setColor('Red')
            .setTitle('🚪 Crew Departure Successful')
            .setThumbnail(process.env.LOGO)
            .setDescription(`
                You have officially left the crew **${crewTag}**.
                👥 **Previous Crew**: ${crewTag}
                🌟 **New Group**: ${DEFAULT_CREW_TAG}
                📌 You are now part of the **${DEFAULT_CREW_TAG}** group by default.
            `)
            .setFooter({
                text: 'Crew Management System',
                iconURL: interaction.user.displayAvatarURL()
            })
            .setTimestamp();

        await interaction.update({
            embeds: [embed],
            flags: MessageFlags.Ephemeral,
            components: []
        });
    } catch (error) {
        console.error(`[LEAVE CREW] Error: ${error.stack}`);
        await sendErrorResponse(interaction, 'An error occurred while leaving your crew. Please try again later.');
    }
}

async function handleDeleteCrew(interaction) {
    try {
        const [crewData] = await queryDatabase(
            'SELECT crew_id, crew_tag FROM crews WHERE crew_owner = ?',
            [interaction.user.id]
        );

        if (!crewData) {
            return sendErrorResponse(interaction, 'You do not own a crew to delete.');
        }

        const {
            crew_id,
            crew_tag
        } = crewData;

        await Promise.all([
            queryDatabase('DELETE FROM crews WHERE crew_id = ?', [crew_id]),
            queryDatabase('UPDATE members SET crew_tag = ? WHERE crew_tag = ?', [DEFAULT_CREW_TAG, crew_tag])
        ]);

        const guild = interaction.guild;
        const crewRole = guild.roles.cache.find(role => role.name === crew_tag);
        if (crewRole) await crewRole.delete();

        const crewFolderPath = path.join(CREWS_FOLDER_PATH, crew_id);
        try {
            await fs.rm(crewFolderPath, {
                recursive: true,
                force: true
            });
        } catch (err) {
            console.error(`[DELETE CREW] Failed to delete folder: ${err.message}`);
        }

        const embed = new EmbedBuilder()
            .setTitle('✅ Crew Successfully Deleted')
            .setColor('Red')
            .setDescription(`
                The crew with tag **${crew_tag}** has been permanently deleted.
                **🗑 Deleted By:** <@${interaction.user.id}>
                **👥 Members Reassigned To:** ${DEFAULT_CREW_TAG}
            `)
            .setFooter({
                text: 'Crew Management System'
            })
            .setTimestamp();

        await interaction.update({
            embeds: [embed],
            flags: MessageFlags.Ephemeral,
            components: []
        });

        await uve.send({
            embeds: [
                new EmbedBuilder()
                .setColor('Red')
                .setTitle('🚨 Crew Deleted')
                .setDescription(`
                        A crew has been deleted:
                        **🏷 Crew Tag:** ${crew_tag}
                        **👑 Deleted By:** <@${interaction.user.id}>
                        **👥 Members Returned To:** ${DEFAULT_CREW_TAG}
                    `)
                .setTimestamp()
            ]
        });
    } catch (error) {
        console.error(`[DELETE CREW] Error: ${error.stack}`);
        await sendErrorResponse(interaction, 'An error occurred while deleting your crew. Please try again later.');
    }
}

async function handleCrewInfoPagination(interaction) {
    try {
        const [action, , page] = interaction.customId.split('_');
        let currentPage = Math.max(0, parseInt(page, 10) || 0);
        currentPage += action === 'prev' ? -1 : 1;

        const { data: crews, totalPages } = await getPaginatedData(
            interaction,
            `SELECT c.crew_tag, c.crew_name, c.crew_owner, c.crew_motto, c.crew_public,
             COUNT(m.discordid) AS member_count
             FROM crews c
             LEFT JOIN members m ON c.crew_tag = m.crew_tag
             GROUP BY c.crew_tag`,
            [],
            5
        );

        if (!crews.length) {
            return sendErrorResponse(interaction, 'There are currently no crews available.');
        }

        const pageCrews = crews.slice(currentPage * 5, (currentPage + 1) * 5);
        const ownerIds = [...new Set(pageCrews.map(c => c.crew_owner))];
        const users = await Promise.all(
            ownerIds.map(id => interaction.client.users.fetch(id).catch(() => ({ username: 'Unknown' })))
        );
        const ownerMap = Object.fromEntries(ownerIds.map((id, i) => [id, users[i].username]));

        const embed = new EmbedBuilder()
            .setColor('DarkRed')
            .setTitle('Crew Information')
            .setThumbnail(process.env.LOGO)
            .setDescription(
                `Page ${currentPage + 1} of ${totalPages}\n\n` +
                pageCrews.map(c => (
                    `Crew Name: ${c.crew_name || 'Unnamed Crew'}\n` +
                    `Crew Tag: ${c.crew_tag}\n` +
                    `Owner: ${ownerMap[c.crew_owner]}\n` +
                    `Members: ${c.member_count}\n` +
                    `Motto: ${c.crew_motto || 'No Motto Set'}\n` +
                    `Visibility: ${c.crew_public ? 'Public' : 'Private'}`
                )).join('\n\n')
            )
            .setFooter({ text: 'Crew Info Command' })
            .setTimestamp();

        const actionRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`prev_page_${currentPage}`)
                .setEmoji('ArrowBackward:1383786315254075423')
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(currentPage === 0),
            new ButtonBuilder()
                .setCustomId(`next_page_${currentPage}`)
                .setEmoji('ArrowForward:1383786328088510604')
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(currentPage >= totalPages - 1)
        );

        await interaction.update({ embeds: [embed], components: [actionRow] });
    } catch (error) {
        console.error('[CREW INFO PAGINATION] Error:', error);
        await sendErrorResponse(interaction, 'An error occurred while processing crew information.');
    }
}


async function handleMemberPagination(interaction) {
    try {
        const embed = interaction.message.embeds[0];
        const currentPage = parseInt(embed?.footer?.text?.match(/Page (\d+)/)?.[1] || '1', 10);
        const platform = embed?.title?.match(/-\s(.+)$/)?.[1]?.trim()?.toLowerCase();
        const selectedPlatform = platform === 'all platforms' ? 'all' : platform;
        const pageSize = 10;

        const filter = selectedPlatform === 'all'
            ? "last_online > NOW() - INTERVAL 2 MINUTE"
            : `last_online > NOW() - INTERVAL 2 MINUTE AND platform_name = '${selectedPlatform}'`;

        const [members, total] = await Promise.all([
            queryDatabase(`SELECT gamertag, platform_name FROM members WHERE ${filter}`),
            queryDatabase(`SELECT COUNT(*) AS total_players FROM members`)
        ]);

        const totalPlayers = total[0]?.total_players || 0;
        const totalPages = Math.max(1, Math.ceil(members.length / pageSize));
        const newPage = interaction.customId === 'next_page' 
            ? Math.min(currentPage + 1, totalPages)
            : interaction.customId === 'previous_page'
                ? Math.max(currentPage - 1, 1)
                : currentPage;

        const paged = members.slice((newPage - 1) * pageSize, newPage * pageSize);
        const playerText = paged.length
            ? paged.map(({ gamertag, platform_name }) => `> ${gamertag} (${platform_name || 'Unknown'})`).join('\n')
            : 'No active members found.';

        const embedResponse = new EmbedBuilder()
            .setTitle(`Current Players Online - ${selectedPlatform === 'all' ? 'All Platforms' : selectedPlatform.toUpperCase()}`)
            .setThumbnail(process.env.LOGO)
            .setColor('Red')
            .setDescription(`${members.length} player(s) online:\n\n${playerText}\n\n**Total Players Registered**: ${totalPlayers} player(s).`)
            .setTimestamp()
            .setFooter({ text: `Page ${newPage} of ${totalPages}` });

        const platformOptions = [
            { label: 'All Platforms', value: 'all' },
            { label: 'Xbox', value: 'xbox360' },
            { label: 'PlayStation', value: 'ps3' }
        ].map(opt => ({ ...opt, default: selectedPlatform === opt.value }));

        const components = [
            new ActionRowBuilder().addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId('platform_filter')
                    .setPlaceholder('Filter by platform')
                    .addOptions(platformOptions)
            ),
            new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                    .setCustomId('previous_page')
                    .setEmoji('ArrowBackward:1383786315254075423')
                    .setStyle(ButtonStyle.Secondary)
                    .setDisabled(newPage === 1),
                new ButtonBuilder()
                    .setCustomId('next_page')
                    .setEmoji('ArrowForward:1383786328088510604')
                    .setStyle(ButtonStyle.Secondary)
                    .setDisabled(newPage >= totalPages)
            )
        ];

        await interaction.update({ embeds: [embedResponse], components });
    } catch (err) {
        console.error('[PLAYERCOUNT] Error:', err);
        await interaction.reply({ content: 'An error occurred while updating player data.', flags: MessageFlags.Ephemeral });
    }
}


async function handleUserManagementButton(interaction) {
    const { customId } = interaction;

    try {
        const [action, ...xuidParts] = customId.split('_');
        const xuid = xuidParts.join('_').replace(/^user_/, '');

        if (!['ban', 'unban'].includes(action) || !xuid) {
            return sendErrorResponse(interaction, 'Invalid action or XUID. Please try again.');
        }

        const bannedStatus = action === 'ban' ? 1 : 0;
        const query = 'UPDATE members SET banned = ? WHERE xuid = ?';
        const result = await queryDatabase(query, [bannedStatus, xuid]);

        if (result.affectedRows === 0) {
            return sendErrorResponse(interaction, 'No matching record found for that XUID.');
        }

        const embed = new EmbedBuilder()
            .setColor(action === 'ban' ? 'Red' : 'Green')
            .setTitle(action === 'ban' ? '🚫 User Banned' : '✅ User Unbanned')
            .setDescription(`User with XUID ${xuid} has been ${action === 'ban' ? 'banned' : 'unbanned'}.`);

        await interaction.update({
            embeds: [embed],
            components: [],
            flags: MessageFlags.Ephemeral
        });
    } catch (error) {
        console.error('[USER MANAGEMENT] Button error:', error);
        await sendErrorResponse(interaction, 'An error occurred while processing your request.');
    }
}

async function handleUnlinkGamertag(interaction) {
    const discordId = interaction.user.id;

    try {
        const [userInfo] = await queryDatabase(
            'SELECT crew_tag FROM members WHERE discordid = ?',
            [discordId]
        );

        if (!userInfo) {
            return sendErrorResponse(interaction, 'No account linked to your Discord ID was found.');
        }

        const { crew_tag } = userInfo;
        const [ownedCrew] = await queryDatabase(
            'SELECT crew_name FROM crews WHERE crew_owner = ?',
            [discordId]
        );

        if (ownedCrew) {
            return sendErrorResponse(interaction,
                `Unlinking is not allowed because you own the crew "${ownedCrew.crew_name}". You must delete the crew before unlinking.`
            );
        }

        if (crew_tag && crew_tag !== '127') {
            return sendErrorResponse(interaction,
                `Unlinking is not allowed because you are a member of the crew "${crew_tag}". You must leave the crew before unlinking.`
            );
        }

        await queryDatabase(
            'UPDATE members SET linkdiscord = 0, discordcode = ?, discordid = ? WHERE discordid = ?',
            ['000000000000', '00000000000000000000', discordId]
        );

        await interaction.update({
            embeds: [
                new EmbedBuilder()
                    .setDescription('✅ Your Discord link information has been cleared successfully.')
                    .setColor('Red')
            ],
            flags: MessageFlags.Ephemeral,
        });
    } catch (error) {
        console.error('[UNLINK] Error:', error);
        await sendErrorResponse(interaction, 'An error occurred while unlinking your Discord information. Please try again later.');
    }
}

async function handleCancelJoinRequest(interaction) {
    try {
        const embed = new EmbedBuilder()
            .setColor('Red')
            .setTitle('❌ Join Canceled')
            .setDescription('No worries — you\'ve backed out of joining the crew.')
            .setFooter({ text: 'Crew Management System' })
            .setTimestamp();

        return interaction.update({
            embeds: [embed],
            components: [],
            ephemeral: true
        });
    } catch (error) {
        console.error('[CANCEL JOIN CREW] Error:', error);
        return sendErrorResponse(interaction, 'Failed to cancel join request.');
    }
}

async function handleSelectPlatform(interaction) {
    try {
        const selectedPlatform = interaction.values[0];
        const pageSize = 10;
        const currentPage = 1;

        const filterCondition = selectedPlatform === 'all'
            ? "last_online > NOW() - INTERVAL 2 MINUTE"
            : `last_online > NOW() - INTERVAL 2 MINUTE AND platform_name = '${selectedPlatform}'`;

        const [activeResults, totalPlayersData] = await Promise.all([
            queryDatabase(`SELECT gamertag, platform_name FROM members WHERE ${filterCondition}`),
            queryDatabase(`SELECT COUNT(*) AS total_players FROM members`)
        ]);

        const playerCount = activeResults.length;
        const totalPlayers = totalPlayersData[0]?.total_players || 0;
        const totalPages = Math.max(1, Math.ceil(playerCount / pageSize));

        const gamertagsList = activeResults
            .slice(0, pageSize)
            .map(({ gamertag, platform_name }) => `> ${gamertag} (${platform_name || 'Unknown'})`)
            .join('\n') || 'No active members found.';

        await interaction.update({
            embeds: [new EmbedBuilder()
                .setTitle(`Current Players Online - ${selectedPlatform === 'all' ? 'All Platforms' : selectedPlatform.toUpperCase()}`)
                .setThumbnail(process.env.LOGO)
                .setColor('Red')
                .setDescription(`${playerCount} player(s) online:\n\n${gamertagsList}\n\n**Total Players Registered**: ${totalPlayers} player(s).`)
                .setTimestamp()
                .setFooter({ text: `Page ${currentPage} of ${totalPages}` })],
            components: [
                new ActionRowBuilder().addComponents(
                    new StringSelectMenuBuilder()
                        .setCustomId('platform_filter')
                        .setPlaceholder('Filter by platform')
                        .addOptions([
                            { label: 'All Platforms', value: 'all', default: selectedPlatform === 'all' },
                            { label: 'Xbox', value: 'xbox360', default: selectedPlatform === 'xbox360' },
                            { label: 'PlayStation', value: 'ps3', default: selectedPlatform === 'ps3' }
                        ])
                ),
                new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setCustomId('previous_page')
                        .setEmoji('ArrowBackward:1383786315254075423')
                        .setStyle(ButtonStyle.Secondary)
                        .setDisabled(currentPage === 1),
                    new ButtonBuilder()
                        .setCustomId('next_page')
                        .setEmoji('ArrowForward:1383786328088510604')
                        .setStyle(ButtonStyle.Secondary)
                        .setDisabled(currentPage >= totalPages)
                )
            ]
        });
    } catch (err) {
        console.error('[PLAYERCOUNT] Error:', err);
        await interaction.reply({ 
            content: 'An error occurred while updating player data.', 
            flags: MessageFlags.Ephemeral 
        });
    }
}

async function handleBackToInfo(interaction) {
    try {
        const discordId = interaction.user.id;

        const [userInfo] = await queryDatabase(
            'SELECT gamertag, linkdiscord, crew_tag, last_online FROM members WHERE discordid = ?',
            [discordId]
        );

        if (!userInfo) {
            return sendErrorResponse(interaction,
                'No information found for your Discord ID. Please link your gamertag using the `/link` command.'
            );
        }

        const { gamertag, linkdiscord, crew_tag, last_online } = userInfo;
        const formattedLastOnline = formatExactTime(last_online);

        const crewColor = crew_tag ?
            (await queryDatabase('SELECT crew_color FROM crews WHERE crew_tag = ?', [crew_tag]))[0]?.crew_color || 'Red' :
            'Red';

        const ownedCrew = await queryDatabase(
            'SELECT crew_name, crew_tag, crew_color, crew_motto, crew_invite FROM crews WHERE crew_owner = ?',
            [discordId]
        );

        const embedDescription = [
            `**Discord ID**: ||${discordId}||`,
            `**Gamertag**: ||${gamertag}||`,
            `**Crew Tag**: ${crew_tag || 'Not Set'}`,
            `**Link Status**: ${linkdiscord === 1 ? 'Linked' : 'Not Linked'}`,
            `**Last Online**: ${formattedLastOnline}`,
            `**Crew Color**: ${crewColor}`,
            ...(ownedCrew.length > 0 ? [
                '**Owned Crew**:',
                `  **Name**: ${ownedCrew[0].crew_name}`,
                `  **Tag**: ${ownedCrew[0].crew_tag}`,
                `  **Color**: ${ownedCrew[0].crew_color || 'Not Set'}`,
                `  **Motto**: ${ownedCrew[0].crew_motto || 'Not Set'}`
            ] : ['**Owned Crew**: You do not own any crew.'])
        ];

        const embed = new EmbedBuilder()
            .setColor(crewColor)
            .setTitle('User Information')
            .setDescription(embedDescription.join('\n'))
            .setFooter({ text: 'Info Command' })
            .setTimestamp();

        const actionRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`leave_crew_${discordId}`)
                .setLabel('Leave Crew')
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(!crew_tag)
        );

        await interaction.update({
            embeds: [embed],
            components: [actionRow],
            flags: MessageFlags.Ephemeral
        });
    } catch (error) {
        console.error('[HANDLE BACK TO INFO] Error:', error);
        await sendErrorResponse(interaction, 'An error occurred while retrieving your information. Please try again later.');
    }
}

async function handleJoinCrewPage(interaction) {
    const page = parseInt(interaction.customId.split('_').pop(), 10) || 0;
    const MAX_OPTIONS = 25;

    const crews = await queryDatabase(
        'SELECT crew_tag, crew_name FROM crews WHERE crew_public = 1'
    );

    const totalPages = Math.ceil(crews.length / MAX_OPTIONS);
    const sliced = crews.slice(page * MAX_OPTIONS, (page + 1) * MAX_OPTIONS);

    const options = [];
    for (const crew of sliced) {
        const [count] = await queryDatabase(
            'SELECT COUNT(*) AS member_count FROM members WHERE crew_tag = ?',
            [crew.crew_tag]
        );

        options.push({
            label: crew.crew_name,
            description: `Tag: ${crew.crew_tag} | Members: ${Number(count?.member_count) || 0}`,
            value: `join_crew_selected_${crew.crew_tag}`
        });
    }

    const selectMenu = new StringSelectMenuBuilder()
        .setCustomId(`join_crew_menu_page_${page}`)
        .setPlaceholder(`Page ${page + 1} of ${totalPages}`)
        .addOptions(options);

    const navButtons = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
        .setCustomId(`join_crew_page_${page - 1}`)
        .setEmoji("ArrowBackward:1383786315254075423")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page <= 0),
        new ButtonBuilder()
        .setCustomId(`join_crew_page_${page + 1}`)
        .setEmoji('ArrowForward:1383786328088510604')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page >= totalPages - 1)
    );

    const embed = new EmbedBuilder()
        .setColor('DarkRed')
        .setTitle('🚩 Explore Public Crews')
        .setDescription('Use the dropdown below to browse and join a **public crew** that fits your style.')
        .addFields({
            name: '🧑‍🤝‍🧑 Total Public Crews',
            value: `${crews.length}`,
            inline: true
        }, {
            name: '📌 Reminder',
            value: 'You can only belong to **one crew at a time**. Confirm wisely!',
            inline: false
        })
        .setThumbnail(process.env.LOGO)
        .setFooter({
            text: `📄 Page ${page + 1} of ${totalPages} — Crew Management System`
        })
        .setTimestamp();

    return interaction.update({
        embeds: [embed],
        components: [new ActionRowBuilder().addComponents(selectMenu), navButtons]
    });
}

async function handleJoinCrewConfirmation(interaction) {
    const crewTag = interaction.customId.replace('confirmjoin_', '');
    const userId = interaction.user.id;

    try {
        const [crew] = await queryDatabase(
            'SELECT crew_id, crew_color FROM crews WHERE crew_tag = ?',
            [crewTag]
        );

        if (!crew) {
            return sendErrorResponse(interaction, '❌ That crew does not exist.');
        }

        await queryDatabase(
            'UPDATE members SET crew_tag = ?, crew_id = ? WHERE discordid = ?',
            [crewTag, crew.crew_id, userId]
        );

        const guild = interaction.guild;
        const member = await guild ?.members.fetch(userId).catch(() => null);
        const crewRole = guild ?.roles.cache.find(role => role.name === crewTag);
        if (member && crewRole) await member.roles.add(crewRole).catch(console.warn);

        const embed = new EmbedBuilder()
            .setColor(crew.crew_color || 'Green')
            .setTitle('✅ Crew Joined')
            .setDescription(`You're now part of the **${crewTag}** crew. Time to show what you're made of!`)
            .addFields({
                name: '🏷 Crew Tag',
                value: crewTag,
                inline: true
            }, {
                name: '🆔 Crew ID',
                value: crew.crew_id.toString(),
                inline: true
            })
            .setFooter({
                text: 'Crew Management System'
            })
            .setTimestamp();

        return interaction.update({
            embeds: [embed],
            components: []
        });
    } catch (err) {
        console.error('[JOIN CREW CONFIRMATION]', err);
        return sendErrorResponse(interaction, '❌ Failed to join the crew. Please try again.');
    }
}

async function handleJoinCrewWithCode(interaction) {
    try {
        const modal = new ModalBuilder()
            .setCustomId('join_crew_modal')
            .setTitle('Join Crew with Invite Code')
            .addComponents(
                new ActionRowBuilder().addComponents(
                    new TextInputBuilder()
                    .setCustomId('invite_code')
                    .setLabel('Enter Invite Code')
                    .setStyle(TextInputStyle.Short)
                    .setMaxLength(12)
                    .setPlaceholder('Enter the invite code for the crew')
                    .setRequired(true)
                )
            );

        return await interaction.showModal(modal);
    } catch (error) {
        console.error(`[HANDLE JOIN CREW WITH CODE] Error: ${error.stack}`);
        return sendErrorResponse(interaction, 'An error occurred while processing your request. Please try again later.');
    }
}

async function handleJoinCrewModalSubmit(interaction) {
    try {

                await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const inviteCode = interaction.fields.getTextInputValue('invite_code').trim();
        const discordId = interaction.user.id;

        const [crewData] = await queryDatabase(
            'SELECT crew_id, crew_tag, crew_name, crew_color FROM crews WHERE crew_invite = ?',
            [inviteCode]
        );

        if (!crewData) {
            return sendErrorResponse(interaction, 'The invite code provided is not valid. Please check and try again.');
        }

        const [userCrewStatus] = await queryDatabase(
            'SELECT crew_tag FROM members WHERE discordid = ?',
            [discordId]
        );

        if (userCrewStatus ?.crew_tag && !/(127)/i.test(userCrewStatus.crew_tag)) {
            return sendErrorResponse(
                interaction,
                `You are already in a crew with the tag **${userCrewStatus.crew_tag}**. Please leave it before joining a new one.`
            );
        }

        await queryDatabase(
            'UPDATE members SET crew_tag = ?, crew_id = ? WHERE discordid = ?',
            [crewData.crew_tag, crewData.crew_id, discordId]
        );

        const guild = interaction.guild;
        const crewRole = guild.roles.cache.find(role => role.name === crewData.crew_tag);
        if (crewRole) {
            const member = await guild.members.fetch(discordId);
            await member.roles.add(crewRole);
        }

        await uve.send({
            embeds: [
                new EmbedBuilder()
                .setColor(crewData.crew_color || 'Blue')
                .setTitle('New Crew Member Joined')
                .setDescription(
                    `**${interaction.user.username}** has joined the crew:\n\n` +
                    `**Crew Name**: ${crewData.crew_name}\n` +
                    `**Crew Tag**: ${crewData.crew_tag}\n` +
                    `**Member ID**: ${discordId}`
                )
                .setFooter({
                    text: 'Crew Notification System'
                })
                .setTimestamp()
            ]
        });

        const successEmbed = new EmbedBuilder()
            .setColor(crewData.crew_color || 'Green')
            .setTitle('🎉 Crew Joined Successfully!')
            .setDescription(
                `You have successfully joined the crew with the following details:\n\n` +
                `**🏷 Crew Tag:** ${crewData.crew_tag}\n` +
                `**🔑 Crew ID:** ${crewData.crew_id}\n` +
                `**🎨 Crew Color:** ${crewData.crew_color || 'Not Set'}\n` +
                `**🎭 Role Assigned:** ${crewRole?.name || 'No role found'}`
            )
            .setFooter({
                text: 'Crew Management System'
            })
            .setTimestamp();

        return interaction.reply({
            embeds: [successEmbed],
            flags: MessageFlags.Ephemeral
        });
    } catch (error) {
        console.error(`[HANDLE JOIN CREW MODAL SUBMIT] Error: ${error.stack}`);
        return sendErrorResponse(interaction, 'An error occurred while processing your request. Please try again later.');
    }
}


async function handleViewCrewDetails(interaction) {
    try {
        const discordId = interaction.user.id;

        const [crewDetails] = await queryDatabase(`
            SELECT 
                crew_tag, crew_id, crew_name, crew_color, crew_owner, crew_motto, crew_invite,
                (SELECT COUNT(*) FROM members WHERE crew_tag = crews.crew_tag) AS member_count
            FROM crews 
            WHERE crew_owner = ? OR crew_tag IN (SELECT crew_tag FROM members WHERE discordid = ?)
        `, [discordId, discordId]);

        if (!crewDetails) {
            return sendErrorResponse(interaction, 'You are not authorized to view the details of this crew.');
        }

        const {
            crew_tag,
            crew_id,
            crew_name,
            crew_color,
            crew_owner,
            crew_motto,
            crew_invite,
            member_count,
        } = crewDetails;

        const ownerName = await interaction.client.users
            .fetch(crew_owner)
            .then(user => user.username)
            .catch(() => 'Unknown');

        const isOwner = discordId === crew_owner;
        const showInviteCode = isOwner && crew_invite === 0;

        const embed = new EmbedBuilder()
            .setTitle('📜 Crew Details')
            .setColor(crew_color || 'Red')
            .setDescription(`
                **Owner:** ${ownerName}
                **ID:** ${crew_id || 'N/A'}
                **Name:** ${crew_name || 'N/A'}
                **Tag:** ${crew_tag || 'N/A'}
                **Motto:** ${crew_motto || 'Not Set'}
                **Color:** ${crew_color || 'Not Set'}
                ${showInviteCode ? `**Invite Code:** ||${crew_invite || 'Not Set'}||` : ''}
                **Total Members:** ${member_count || 0}
            `)
            .setFooter({
                text: 'Crew Information'
            })
            .setTimestamp();

        const actionRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
            .setCustomId('back_to_main')
            .setLabel('Back to Crew')
            .setStyle(ButtonStyle.Secondary)
        );

        await interaction.update({
            embeds: [embed],
            components: [actionRow],
            flags: MessageFlags.Ephemeral
        });

    } catch (error) {
        console.error(`[HANDLE VIEW CREW DETAILS] Error: ${error.stack}`);
        await sendErrorResponse(interaction, 'An error occurred while retrieving the crew details. Please try again later.');
    }
}

async function handleBackToCrew(interaction, discordId) {
    try {
        discordId = discordId || interaction.user.id;

        const [memberData] = await queryDatabase(
            'SELECT crew_tag FROM members WHERE discordid = ?',
            [discordId]
        );

        if (!memberData ?.crew_tag || memberData.crew_tag === DEFAULT_CREW_TAG) {
            return sendErrorResponse(interaction, 'You are not currently in a crew.');
        }

        const crewTag = memberData.crew_tag;

        const [crewDetails] = await queryDatabase(
            'SELECT crew_owner, crew_color, crew_public, crew_invite FROM crews WHERE crew_tag = ?',
            [crewTag]
        );

        if (!crewDetails) {
            return sendErrorResponse(interaction, 'Crew information not found. The crew may have been deleted.');
        }

        const [crewMemberCountData] = await queryDatabase(
            'SELECT COUNT(*) AS member_count FROM members WHERE crew_tag = ?',
            [crewTag]
        );

        const ownerName = crewDetails ?.crew_owner ?
            await interaction.client.users
            .fetch(crewDetails.crew_owner)
            .then(user => user.username)
            .catch(() => 'Unknown') :
            'Unknown';

        const isOwner = crewDetails ?.crew_owner === discordId;
        const crewOwnerDisplay = isOwner ? 'You (You are the crew owner)' : ownerName;

        const inviteCodeText =
            isOwner && crewDetails ?.crew_public === 0 ?
            `\n\n**Invite Code:** Your crew is private. Use the code **${crewDetails.crew_invite}** to invite new members.` :
            '';

        const embed = new EmbedBuilder()
            .setColor(crewDetails ?.crew_color || 'Green')
            .setTitle('Your Crew')
            .setDescription(`
                You are part of the crew with tag **${crewTag}**.
                **Owner:** ${crewOwnerDisplay}
                **Members:** ${crewMemberCountData?.member_count || 0}${inviteCodeText}
            `)
            .setFooter({
                text: 'Crew Management System'
            })
            .setTimestamp();

        const actionRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
            .setCustomId('view_crew_details')
            .setLabel('View Crew Details')
            .setStyle(ButtonStyle.Secondary),
            new ButtonBuilder()
            .setCustomId('edit_crew_tag')
            .setLabel('Edit Crew Tag')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(!isOwner),
            new ButtonBuilder()
            .setCustomId('delete_crew')
            .setLabel('Delete Crew')
            .setStyle(ButtonStyle.Danger)
            .setDisabled(!isOwner)
        );

        await interaction.update({
            embeds: [embed],
            components: [actionRow]
        });
    } catch (error) {
        console.error('[HANDLE BACK TO CREW] Error:', error);
        await sendErrorResponse(interaction, 'An error occurred while retrieving crew information. Please try again later.');
    }
}

module.exports = {
    name: Events.InteractionCreate,
    async execute(interaction, client) {
        if (![interaction.isChatInputCommand(), interaction.isButton(), interaction.isModalSubmit(), interaction.isStringSelectMenu()].some(Boolean)) return;

        try {
            const interactionHandlers = {
                isChatInputCommand: handleCommandInteraction,
                isButton: handleButtonInteraction,
                isModalSubmit: handleModalSubmit,
                isStringSelectMenu: handleSelectMenuInteraction
            };

            for (const [checkMethod, handler] of Object.entries(interactionHandlers)) {
                if (interaction[checkMethod]()) return await handler(interaction, client);
            }
        } catch (error) {
            console.error(`[INTERACTION] Error: ${error.stack}`);
        }
    }
};