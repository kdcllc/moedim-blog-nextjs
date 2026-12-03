// Contact form + newsletter infrastructure (resource-group scope).
// Deploy: az deployment group create -g <rg> -f infra/main.bicep -p @infra/main.parameters.example.json

@description('Region for the storage account (Communication Services resources are always global).')
param location string = resourceGroup().location

@description('Prefix used to name the resources.')
param namePrefix string = 'moedim'

@description('Data residency location for the Communication Services resources.')
param dataLocation string = 'United States'

var suffix = uniqueString(resourceGroup().id)
var storageName = toLower(take('${replace(namePrefix, '-', '')}${suffix}', 24))

resource emailService 'Microsoft.Communication/emailServices@2023-04-01' = {
  name: '${namePrefix}-email'
  location: 'global'
  properties: {
    dataLocation: dataLocation
  }
}

resource emailDomain 'Microsoft.Communication/emailServices/domains@2023-04-01' = {
  parent: emailService
  name: 'AzureManagedDomain'
  location: 'global'
  properties: {
    domainManagement: 'AzureManaged'
  }
}

resource communicationService 'Microsoft.Communication/communicationServices@2023-04-01' = {
  name: '${namePrefix}-acs'
  location: 'global'
  properties: {
    dataLocation: dataLocation
    linkedDomains: [
      emailDomain.id
    ]
  }
}

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: storageName
  location: location
  sku: {
    name: 'Standard_LRS'
  }
  kind: 'StorageV2'
  properties: {
    minimumTlsVersion: 'TLS1_2'
    allowBlobPublicAccess: false
    supportsHttpsTrafficOnly: true
  }
}

resource tableService 'Microsoft.Storage/storageAccounts/tableServices@2023-05-01' = {
  parent: storage
  name: 'default'
}

resource subscribersTable 'Microsoft.Storage/storageAccounts/tableServices/tables@2023-05-01' = {
  parent: tableService
  name: 'subscribers'
}

resource ratelimitsTable 'Microsoft.Storage/storageAccounts/tableServices/tables@2023-05-01' = {
  parent: tableService
  name: 'ratelimits'
}

resource sentpostsTable 'Microsoft.Storage/storageAccounts/tableServices/tables@2023-05-01' = {
  parent: tableService
  name: 'sentposts'
}

output communicationServiceName string = communicationService.name
output storageAccountName string = storage.name
output mailFrom string = 'DoNotReply@${emailDomain.properties.mailFromSenderDomain}'
