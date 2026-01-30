import * as vscode from 'vscode';
import * as path from 'path';

export class TaskTreeDataProvider implements vscode.TreeDataProvider<TaskTreeItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<TaskTreeItem | undefined | null | void> = new vscode.EventEmitter<TaskTreeItem | undefined | null | void>();
    readonly onDidChangeTreeData: vscode.Event<TaskTreeItem | undefined | null | void> = this._onDidChangeTreeData.event;

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: TaskTreeItem): vscode.TreeItem {
        return element;
    }

    async getChildren(element?: TaskTreeItem): Promise<TaskTreeItem[]> {
        if (!element) {
            // Nivel raíz - mostrar todas las tareas
            const tasks = await vscode.tasks.fetchTasks();
            return tasks.map(task => new TaskTreeItem(task));
        }
        return []; // Por ahora no tenemos hijos anidados
    }
}

class TaskTreeItem extends vscode.TreeItem {
    constructor(public readonly task: vscode.Task) {
        super(task.name, vscode.TreeItemCollapsibleState.None);
        
        this.tooltip = `${task.name} - ${task.source}`;
        this.description = task.detail || task.source;
        
        // Icono según el tipo de tarea
       // this.iconPath = this.getIconForTaskType(task);
        
        // Context value para los menús contextuales
        this.contextValue = 'taskItem';
    }

    private getIconForTaskType(task: vscode.Task): { light: string, dark: string } {
        const iconPath = (name: string) => ({
            light: path.join(__filename, '..', '..', 'resources', 'light', `${name}.svg`).toString(),
            dark: path.join(__filename, '..', '..', 'resources', 'dark', `${name}.svg`).toString()
        });

        
        return iconPath('wreck'); // Icono genérico para todas las tareas
    }
}