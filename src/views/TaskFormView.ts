
import * as vscode from 'vscode';

export class TaskFormView {
    
    static async createNewTask(context: vscode.ExtensionContext): Promise<void> {
        const taskConfig = await this.showTaskForm();
        if (taskConfig) {
            await this.saveTaskToWorkspace(taskConfig);
        }
    }

    static async editTask(context: vscode.ExtensionContext, existingTask: vscode.Task): Promise<void> {
        const taskConfig = await this.showTaskForm(existingTask);
        if (taskConfig) {
            await this.updateTaskInWorkspace(existingTask.name, taskConfig);
        }
    }

    private static async showTaskForm(existingTask?: vscode.Task): Promise<any> {
        // Paso 1: Nombre de la tarea
        const label = await vscode.window.showInputBox({
            placeHolder: 'My Build Task',
            prompt: 'Enter a name for this task',
            value: existingTask?.name,
            validateInput: (value) => {
                if (!value || value.trim().length === 0) {
                    return 'Task name is required';
                }
                return null;
            }
        });

        if (!label) { return undefined; }

        // Paso 2: Tipo de tarea
        const type = await vscode.window.showQuickPick([
            { label: 'shell', description: 'Shell command' },
            { label: 'process', description: 'Process execution' },
            { label: 'npm', description: 'NPM script' }
        ], {
            placeHolder: 'Select task type',
            ignoreFocusOut: true
        });

        if (!type) { return undefined; }

        // Paso 3: Comando
        const command = await vscode.window.showInputBox({
            placeHolder: 'npm run build, echo "Hello", etc.',
            prompt: 'Enter the command to execute',
            value: existingTask?.definition.command || '',
            validateInput: (value) => {
                if (!value || value.trim().length === 0) {
                    return 'Command is required';
                }
                return null;
            }
        });

        if (!command) { return undefined; }

        return {
            label,
            type: type.label,
            command,
            group: 'build'
        };
    }

    private static async saveTaskToWorkspace(taskConfig: any): Promise<void> {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders) {
            vscode.window.showErrorMessage('No workspace folder open');
            return;
        }

        // Asegurar que existe la carpeta .vscode
        const vscodeDirUri = vscode.Uri.joinPath(workspaceFolders[0].uri, '.vscode');
        try {
            await vscode.workspace.fs.stat(vscodeDirUri);
        } catch {
            await vscode.workspace.fs.createDirectory(vscodeDirUri);
        }

        const tasksJsonUri = vscode.Uri.joinPath(vscodeDirUri, 'tasks.json');
        
        try {
            let tasksJson = { version: "2.0.0", tasks: [] as any[] };
            
            // Leer archivo existente si existe
            try {
                const content = await vscode.workspace.fs.readFile(tasksJsonUri);
                tasksJson = JSON.parse(content.toString());
            } catch (error) {
                // Archivo no existe, usar default
            }

            // Crear nueva tarea
            const newTask: any = {
                label: taskConfig.label,
                type: taskConfig.type,
                command: taskConfig.command,
                group: taskConfig.group,
                presentation: {
                    echo: true,
                    reveal: 'always',
                    focus: false,
                    panel: 'shared'
                },
                problemMatcher: []
            };

            // Limpiar propiedades vacías
            Object.keys(newTask).forEach(key => {
                if (newTask[key] === undefined || newTask[key] === '') {
                    delete newTask[key];
                }
            });

            tasksJson.tasks.push(newTask);

            // Escribir archivo
            await vscode.workspace.fs.writeFile(
                tasksJsonUri, 
                Buffer.from(JSON.stringify(tasksJson, null, 4))
            );
            
            vscode.window.showInformationMessage(`Task "${taskConfig.label}" created successfully!`);
            
        } catch (error: any) {
            vscode.window.showErrorMessage(`Error saving task: ${error.message}`);
        }
    }

    private static async updateTaskInWorkspace(taskName: string, updatedConfig: any): Promise<void> {
        // Por implementar en la siguiente iteración
        vscode.window.showInformationMessage(`Updating task "${taskName}" - Coming soon!`);
    }
}