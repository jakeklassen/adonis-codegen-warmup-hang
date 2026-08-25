import transmit from '@adonisjs/transmit/services/main'

transmit.authorize('demo/:id', () => true)
