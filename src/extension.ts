import * as vscode from 'vscode';
import { TaskTreeDataProvider } from './providers/TaskTreeDataProvider';
import { TaskFormView } from './views/TaskFormView';
import { TaskVisualEditorPanel } from './webview/TaskVisualEditorPanel';

export function activate(context: vscode.ExtensionContext) {
    console.log('Task Visual Editor is now active!');

    // Registrar el proveedor de datos para el explorador
    const taskTreeDataProvider = new TaskTreeDataProvider();
    
    const treeView = vscode.window.createTreeView('taskVisualExplorer', {
        treeDataProvider: taskTreeDataProvider,
        showCollapseAll: true
    });

    // Registrar comandos
    const commands = [
        vscode.commands.registerCommand('taskVisualEditor.createTask', () => {
            TaskVisualEditorPanel.createOrShow(context.extensionUri);
        }),
        vscode.commands.registerCommand('taskVisualEditor.openVisualEditor', () => {
            TaskVisualEditorPanel.createOrShow(context.extensionUri);
        }),
        vscode.commands.registerCommand('taskVisualEditor.openVisualEditorForTask', (taskItem) => {
            const taskData = {
                label: taskItem.task.name,
                type: taskItem.task.definition.type || 'shell',
                command: taskItem.task.definition.command || '',
                args: taskItem.task.definition.args || [],
                group: taskItem.task.definition.group || 'none',
                presentation: taskItem.task.presentationOptions || {
                    echo: true,
                    reveal: 'always',
                    focus: false,
                    panel: 'shared'
                },
                problemMatcher: taskItem.task.problemMatchers || [],
                options: taskItem.task.definition.options || { cwd: '${workspaceFolder}' }
            };
            TaskVisualEditorPanel.createOrShow(context.extensionUri, taskData);
        }),
        vscode.commands.registerCommand('taskVisualEditor.editTask', (taskItem) => {
            TaskFormView.editTask(context, taskItem.task);
        }),
        vscode.commands.registerCommand('taskVisualEditor.runTask', (taskItem) => {
            vscode.tasks.executeTask(taskItem.task);
        }),
        vscode.commands.registerCommand('taskVisualEditor.refresh', () => {
            taskTreeDataProvider.refresh();
        }),
        vscode.commands.registerCommand('taskVisualEditor.openExplorer', () => {
            vscode.commands.executeCommand('taskVisualExplorer.focus');
        })
    ];

    // Suscribir todos los comandos al contexto
    context.subscriptions.push(...commands, treeView);
    
    // Refresh inicial
    setTimeout(() => taskTreeDataProvider.refresh(), 1000);
}

export function deactivate() {}